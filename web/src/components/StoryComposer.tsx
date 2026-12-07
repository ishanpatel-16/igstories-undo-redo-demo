// Story editor ("Add to story"): the media (photo / Create-mode gradient / Layout grid) plus everything from the
// right-hand tool rail — Text, Stickers, Audio, Mention, Background, Draw, Download, More — then Your story /
// Close Friends / Share.
import { describeStoryEdit, useUndoRedo, type StoryEditDoc } from '@stories/undo-redo'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  defaultSticker, LAYOUTS, songById, SONGS, strokeHit,
  type BrushTool, type CreatorDoc, type CreatorMusic, type CreatorSticker, type Song, type StickerData, type Stroke,
} from '../creator/creatorData'
import {
  AudioPicker, BackgroundBar, ClipEditor, DiscardDialog, DrawToolbar, EmojiPicker, GifPicker, MentionSheet, MoreMenu,
  newEditable, newTextDraft, pickers, ShareSheet, SongArt, StickerEditor, StickerTray, TextEditor,
  type Person, type TextDraft, type TrayPick,
} from '../creator/panels'
import { DrawingLayer, EFFECT_CSS, gradientCss, StickerBody, stickerTransform } from '../creator/render'
import { DeletedToast, UndoRedoButtons } from '../creator/UndoRedoControls'
import { AtIcon, ChevronIcon, CloseIcon, DownloadIcon, RailMoreIcon, RailMusicIcon, SquiggleIcon, StickerIcon } from './Icons'
import { LinkStickerView } from './StoryLinks'

export type ComposeSource =
  | { kind: 'photo'; file: File; boomerang?: boolean; effect?: string }
  | { kind: 'create'; background: string[] }
  | { kind: 'layout'; layout: string; cells: (File | null)[]; effect?: string }

export interface ComposeResult {
  link_stickers?: { url: string; text: string; x: number; y: number; w: number; h: number }[]
  creator: CreatorDoc
  close_friends: boolean
  photo_files: Record<string, File> // sticker id -> picked photo (uploaded before configure)
}

/** Everything needed to reopen the editor (Save draft). */
export interface ComposeDraft {
  source: ComposeSource
  stickers: CreatorSticker[]
  links: LinkSt[]
  drawings: Stroke[]
  background?: string[]
  music?: CreatorMusic
  caption: string
  photoFiles: Record<string, File>
  savedAt: number
}

type LinkSt = { id: string; url: string; text: string; x: number; y: number; w: number; h: number }
type StoryDoc = StoryEditDoc<CreatorSticker, LinkSt, Stroke, CreatorMusic>
type Editable = Parameters<typeof StickerEditor>[0]['initial']
type Panel =
  | null
  | { t: 'text'; id?: string }
  | { t: 'stickers' | 'audio' | 'mention' | 'draw' | 'more' | 'share' | 'discard' | 'link' | 'location' | 'charity' | 'highlight' | 'person' | 'emoji' | 'gifs' }
  | { t: 'edit'; data: Editable; id?: string }
  | { t: 'clip'; song: Song }
  | { t: 'background'; prev?: string[] }

function shortUrl(u: string) {
  try {
    const x = new URL(u)
    return x.hostname.replace(/^www\./, '') + (x.pathname.length > 1 ? '/…' : '')
  } catch {
    return u
  }
}
const EDITABLE = new Set(['poll', 'questions', 'slider', 'countdown', 'add_yours', 'hashtag'])

export function StoryComposer({
  source,
  draft,
  avatarUrl,
  people = [],
  closeFriendsCount = 0,
  onCancel,
  onSaveDraft,
  onShare,
}: {
  source: ComposeSource
  draft?: ComposeDraft
  avatarUrl?: string
  people?: Person[]
  closeFriendsCount?: number
  onCancel: () => void
  onSaveDraft?: (d: ComposeDraft) => void
  onShare: (r: ComposeResult) => void
}) {
  const file = source.kind === 'photo' ? source.file : null
  const [url, setUrl] = useState<string>()
  const [cellUrls, setCellUrls] = useState<(string | null)[]>([])
  const [stickers, setStickers] = useState<CreatorSticker[]>(draft?.stickers ?? [])
  const [links, setLinks] = useState<LinkSt[]>(draft?.links ?? [])
  const [drawings, setDrawings] = useState<Stroke[]>(draft?.drawings ?? [])
  const [background, setBackground] = useState<string[] | undefined>(source.kind === 'create' ? source.background : draft?.background)
  const [music, setMusic] = useState<CreatorMusic | undefined>(draft?.music)
  const [caption, setCaption] = useState(draft?.caption ?? '')
  const [aiLabel, setAiLabel] = useState(false)
  const [commentsOff, setCommentsOff] = useState(false)
  const [mentionsHidden, setMentionsHidden] = useState<string[]>([])
  const [panel, setPanel] = useState<Panel>(source.kind === 'create' && !draft ? { t: 'text' } : null)
  const [railOpen, setRailOpen] = useState(false)
  const [suggestDismissed, setSuggestDismissed] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const [deletedToastKey, setDeletedToastKey] = useState(0) // 0 = hidden; a new key restarts the toast
  const [linkDraft, setLinkDraft] = useState({ url: '', text: '' })
  // draw
  const [brush, setBrush] = useState<BrushTool>('pen')
  const [brushColor, setBrushColor] = useState('#ffffff')
  const [brushSize, setBrushSize] = useState(0.012)
  const [liveStroke, setLiveStroke] = useState<Stroke | null>(null)
  // drag / pinch
  const [dragging, setDragging] = useState<string | null>(null)
  const [gesturing, setGesturing] = useState(false) // a pointer is down on a sticker / link
  const [trashHot, setTrashHot] = useState(false)
  const card = useRef<HTMLDivElement>(null)
  const photoFiles = useRef<Record<string, File>>(draft?.photoFiles ?? {})
  const photoKind = useRef<'photo' | 'cutout' | 'frame' | 'photostrip'>('photo')
  const photoInput = useRef<HTMLInputElement>(null)
  const linkSeq = useRef(1)

  const flash = (m: string) => {
    setToast(m)
    window.setTimeout(() => setToast(null), 2200)
  }

  // ---- undo / redo (@stories/undo-redo): the story's editable layers, and how to write them back
  const storyDoc: StoryDoc = { stickers, links, drawings, background, music, caption }
  const applyStoryPatch = useCallback((patch: Partial<StoryDoc>) => {
    if (patch.stickers) setStickers(patch.stickers)
    if (patch.links) setLinks(patch.links)
    if (patch.drawings) setDrawings(patch.drawings)
    if (patch.caption !== undefined) setCaption(patch.caption)
    // "No background" and "no music" are undefined values, so these check for the key instead.
    if ('background' in patch) setBackground(patch.background)
    if ('music' in patch) setMusic(patch.music)
  }, [])
  // A drag, pinch or background preview is recorded once, when it ends.
  const history = useUndoRedo(storyDoc, applyStoryPatch, { describe: describeStoryEdit, paused: gesturing || panel?.t === 'background' })
  const hideDeletedToast = () => setDeletedToastKey(0)
  // The draw toolbar has its own undo. When the newest edit is a stroke it goes through the shared
  // stacks, so redo still works; otherwise it just erases the last stroke.
  const undoStroke = () => {
    if (history.nextUndo?.changedKeys.includes('drawings')) return history.undo()
    setDrawings((strokes) => strokes.slice(0, -1))
  }
  // ---- media URLs (create + revoke in the same effect: StrictMode-safe)
  useEffect(() => {
    if (!file) return
    const u = URL.createObjectURL(file)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [file])
  useEffect(() => {
    if (source.kind !== 'layout') return
    const us = source.cells.map((c) => (c ? URL.createObjectURL(c) : null))
    setCellUrls(us)
    return () => us.forEach((u) => u && URL.revokeObjectURL(u))
  }, [source])

  // ---- geometry helpers
  const rel = (e: { clientX: number; clientY: number }) => {
    const r = card.current!.getBoundingClientRect()
    return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height] as [number, number]
  }
  const posOf = (id: string) => stickers.find((s) => s.id === id) ?? links.find((l) => l.id === id)
  const patch = (id: string, p: Partial<CreatorSticker>) => {
    setStickers((l) => l.map((s) => (s.id === id ? ({ ...s, ...p } as CreatorSticker) : s)))
    if (p.x !== undefined || p.y !== undefined) setLinks((l) => l.map((s) => (s.id === id ? { ...s, x: p.x ?? s.x, y: p.y ?? s.y } : s)))
  }
  const remove = (id: string) => {
    setStickers((l) => l.filter((s) => s.id !== id))
    setLinks((l) => l.filter((s) => s.id !== id))
    delete photoFiles.current[id]
  }

  // ---- drag (1 pointer) + pinch/rotate (2 pointers) + wheel; drag onto the bin to delete
  const g = useRef<{
    id: string; ptrs: Map<number, [number, number]>; start: { x: number; y: number; scale: number; rot: number }
    from: [number, number]; dist?: number; ang?: number; moved: boolean
  } | null>(null)
  const onItemDown = (id: string) => (e: React.PointerEvent) => {
    if (panel) return
    e.stopPropagation()
    e.currentTarget.setPointerCapture?.(e.pointerId)
    const p = rel(e)
    const s = posOf(id)!
    const sc = 'scale' in s ? s.scale : 1
    const rt = 'rot' in s ? s.rot : 0
    if (g.current && g.current.id === id) {
      g.current.ptrs.set(e.pointerId, p)
      const [a, b] = [...g.current.ptrs.values()]
      g.current.dist = Math.hypot(a[0] - b[0], (a[1] - b[1]) * 16 / 9)
      g.current.ang = Math.atan2((b[1] - a[1]) * 16 / 9, b[0] - a[0])
      g.current.start = { x: s.x, y: s.y, scale: sc, rot: rt }
      return
    }
    g.current = { id, ptrs: new Map([[e.pointerId, p]]), start: { x: s.x, y: s.y, scale: sc, rot: rt }, from: p, moved: false }
    setGesturing(true)
  }
  const onCardMove = (e: React.PointerEvent) => {
    if (panel?.t === 'draw') return drawMove(e)
    const st = g.current
    if (!st || !st.ptrs.has(e.pointerId)) return
    const p = rel(e)
    st.ptrs.set(e.pointerId, p)
    if (st.ptrs.size >= 2 && st.dist) {
      const [a, b] = [...st.ptrs.values()]
      const dist = Math.hypot(a[0] - b[0], (a[1] - b[1]) * 16 / 9)
      const ang = Math.atan2((b[1] - a[1]) * 16 / 9, b[0] - a[0])
      patch(st.id, { scale: Math.min(4, Math.max(0.3, st.start.scale * (dist / st.dist))), rot: st.start.rot + ((ang - st.ang!) * 180) / Math.PI })
      st.moved = true
      return
    }
    const dx = p[0] - st.from[0]
    const dy = p[1] - st.from[1]
    if (!st.moved && Math.hypot(dx, dy) < 0.006) return
    st.moved = true
    setDragging(st.id)
    patch(st.id, { x: Math.min(0.98, Math.max(0.02, st.start.x + dx)), y: Math.min(0.98, Math.max(0.02, st.start.y + dy)) })
    setTrashHot(p[1] > 0.86 && Math.abs(p[0] - 0.5) < 0.12)
  }
  const onCardUp = (e: React.PointerEvent) => {
    if (panel?.t === 'draw') return drawUp()
    const st = g.current
    if (!st) return
    st.ptrs.delete(e.pointerId)
    if (st.ptrs.size) return
    g.current = null
    setDragging(null)
    setGesturing(false)
    if (trashHot) {
      remove(st.id)
      setDeletedToastKey((key) => key + 1)
      setTrashHot(false)
      return
    }
    if (!st.moved) tapSticker(st.id)
  }
  const onWheel = (id: string) => (e: React.WheelEvent) => {
    if (panel) return
    e.stopPropagation()
    const s = stickers.find((x) => x.id === id)
    if (!s) return
    if (e.shiftKey || e.altKey) patch(id, { rot: s.rot + e.deltaY / 4 })
    else patch(id, { scale: Math.min(4, Math.max(0.3, s.scale * Math.exp(-e.deltaY / 500))) })
  }
  const tapSticker = (id: string) => {
    const s = stickers.find((x) => x.id === id)
    if (!s) return
    if (s.kind === 'text') setPanel({ t: 'text', id })
    else if (EDITABLE.has(s.kind)) setPanel({ t: 'edit', data: s as unknown as Editable, id })
    else if (s.kind === 'time') patch(id, { style: s.style === 'digital' ? 'date' : 'digital' } as Partial<CreatorSticker>)
    else if (s.kind === 'music') {
      const song = songById(music?.id ?? '')
      if (song) setPanel({ t: 'clip', song })
    }
  }

  // ---- drawing
  const drawDown = (e: React.PointerEvent) => {
    e.currentTarget.setPointerCapture?.(e.pointerId)
    const p = rel(e)
    if (brush === 'eraser') {
      setDrawings((d) => d.filter((s) => !strokeHit(s, p[0], p[1], brushSize)))
      return
    }
    setLiveStroke({ tool: brush, color: brushColor, size: brushSize, points: [p] })
  }
  const drawMove = (e: React.PointerEvent) => {
    if (!e.buttons) return
    const p = rel(e)
    if (brush === 'eraser') return setDrawings((d) => d.filter((s) => !strokeHit(s, p[0], p[1], brushSize)))
    setLiveStroke((s) => (s ? { ...s, points: [...s.points, [+p[0].toFixed(4), +p[1].toFixed(4)]] } : s))
  }
  const drawUp = () => {
    if (liveStroke) setDrawings((d) => [...d, liveStroke])
    setLiveStroke(null)
  }

  // ---- adding things
  const add = (data: StickerData, x?: number, y?: number) => {
    // Like the app, a new sticker lands in the middle — but nudge it to a free slot so it doesn't hide another.
    if (x === undefined && y === undefined) {
      const slots = [0.5, 0.32, 0.68, 0.22, 0.78, 0.4, 0.6]
      y = slots.find((sy) => stickers.every((o) => Math.abs(o.y - sy) > 0.12 || Math.abs(o.x - 0.5) > 0.3)) ?? 0.5
    }
    const s = defaultSticker(data, x, y)
    setStickers((l) => [...l, s])
    return s
  }
  const finishText = (t: TextDraft, id?: string) => {
    setPanel(null)
    if (!t.text.trim()) {
      if (id) remove(id)
      return
    }
    if (id) setStickers((l) => l.map((s) => (s.id === id ? ({ ...s, ...t } as CreatorSticker) : s)))
    else add(t, 0.5, 0.42)
  }
  const pickFromTray = (k: TrayPick) => {
    switch (k) {
      case 'location': case 'emoji': case 'gifs': case 'link': case 'highlight':
        return setPanel({ t: k })
      case 'mention': return setPanel({ t: 'person' })
      case 'donation': return setPanel({ t: 'charity' })
      case 'music': return setPanel({ t: 'audio' })
      case 'poll': case 'questions': case 'slider': case 'countdown': case 'add_yours': case 'hashtag':
        return setPanel({ t: 'edit', data: newEditable(k, avatarUrl) })
      case 'photo': case 'cutout': case 'frame': case 'photostrip':
        photoKind.current = k
        setPanel(null)
        return photoInput.current?.click()
      case 'avatar':
        setPanel(null)
        return avatarUrl ? add({ kind: 'avatar', url: avatarUrl }, 0.5, 0.5) : flash('No profile photo yet')
      case 'time':
        setPanel(null)
        return add({ kind: 'time', ts: Date.now(), style: 'digital' }, 0.5, 0.3)
      case 'text':
        return setPanel({ t: 'text' })
    }
  }
  const onPhotoPicked = (f?: File) => {
    if (photoInput.current) photoInput.current.value = ''
    if (!f) return
    const kind = photoKind.current
    const s = add({ kind, src: URL.createObjectURL(f) } as StickerData, 0.5, 0.45)
    photoFiles.current[s.id] = f
  }
  const addLink = () => {
    const raw = linkDraft.url.trim()
    if (raw) {
      const full = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`
      setLinks((l) => [...l, { id: `L${linkSeq.current++}`, url: full, text: linkDraft.text.trim() || shortUrl(full), x: 0.5, y: 0.75, w: 0, h: 0 }])
    }
    setLinkDraft({ url: '', text: '' })
    setPanel(null)
  }
  const chooseMusic = (m: CreatorMusic) => {
    setMusic(m)
    setPanel(null)
    setStickers((l) => {
      const rest = l.filter((s) => s.kind !== 'music')
      if (m.style === 'none') return rest
      const old = l.find((s) => s.kind === 'music')
      return [...rest, { ...(old ?? defaultSticker({ kind: 'music', title: '', artist: '', art: '', style: 'card' }, 0.5, 0.3)), title: m.title, artist: m.artist, art: m.art, style: m.style } as CreatorSticker]
    })
  }

  // ---- share / draft / download
  const dirty = stickers.length + links.length + drawings.length > 0 || !!music || !!caption || (source.kind !== 'create' && !!background)
  const measureLinks = () => {
    const c = card.current
    if (!c) return links
    const r = c.getBoundingClientRect()
    return links.map((l) => {
      const b = c.querySelector<HTMLElement>(`[data-ct="${l.id}"] > *`)?.getBoundingClientRect()
      return b ? { ...l, w: +(b.width / r.width).toFixed(4), h: +(b.height / r.height).toFixed(4) } : l
    })
  }
  const share = (closeFriends: boolean) => {
    const creator: CreatorDoc = {
      v: 1,
      background,
      caption: caption.trim() || undefined,
      comments_off: commentsOff || undefined,
      ai_label: aiLabel || undefined,
      boomerang: (source.kind === 'photo' && source.boomerang) || undefined,
      effect: (source.kind !== 'create' && source.effect) || undefined,
      mentions_hidden: mentionsHidden.length ? mentionsHidden : undefined,
      music,
      drawings: drawings.length ? drawings : undefined,
      stickers: stickers.length ? stickers : undefined,
    }
    onShare(
      {
        link_stickers: measureLinks().map(({ url: u, text, x, y, w, h }) => ({ url: u, text, x, y, w, h })),
        creator,
        close_friends: closeFriends,
        photo_files: { ...photoFiles.current },
      },
    )
  }
  const saveDraft = () => {
    onSaveDraft?.({ source, stickers, links, drawings, background, music, caption, photoFiles: { ...photoFiles.current }, savedAt: Date.now() })
    onCancel()
  }
  const download = async () => {
    try {
      const blob = await renderDownload({ source, url, cellUrls, background, drawings, stickers })
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = `story-${Date.now()}.png`
      a.click()
      window.setTimeout(() => URL.revokeObjectURL(a.href), 2000)
      flash('Saved (photo, drawings and text)')
    } catch {
      flash("Couldn't save")
    }
  }

  const suggested = SONGS[0]
  const inset = !!background && source.kind !== 'create'
  const mediaFilter = source.kind !== 'create' && source.effect ? EFFECT_CSS[source.effect] : undefined
  const rail: { id: string; label: string; icon: React.ReactNode; on: () => void }[] = useMemo(() => [
    { id: 'text', label: 'Text', icon: <span className="ct-aa">Aa</span>, on: () => setPanel({ t: 'text' }) },
    { id: 'stickers', label: 'Stickers', icon: <StickerIcon />, on: () => setPanel({ t: 'stickers' }) },
    { id: 'audio', label: 'Audio', icon: <RailMusicIcon />, on: () => setPanel({ t: 'audio' }) },
    { id: 'mention', label: 'Mention', icon: <AtIcon />, on: () => setPanel({ t: 'mention' }) },
    { id: 'background', label: 'Background', icon: <span className="ct-bg-dot" style={{ background: background ? gradientCss(background, 135) : 'conic-gradient(#fcaf45,#e1306c,#833ab4,#fcaf45)' }} />, on: () => setPanel({ t: 'background', prev: background }) },
    { id: 'draw', label: 'Draw', icon: <SquiggleIcon />, on: () => { setPanel({ t: 'draw' }); setRailOpen(false) } },
    { id: 'download', label: 'Download', icon: <DownloadIcon />, on: download },
    { id: 'more', label: 'More', icon: <RailMoreIcon />, on: () => setPanel({ t: 'more' }) },
    // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [background, stickers, drawings, url, cellUrls])
  const visibleRail = railOpen ? rail : rail.slice(0, 5)
  const editingText = panel?.t === 'text' && panel.id ? stickers.find((s) => s.id === panel.id) : undefined

  return (
    <div className="composer" role="dialog" aria-label="Add to your story">
      <div className="ct-column">
        <div
          className={`composer-card ${panel?.t === 'draw' ? 'drawing' : ''}`}
          ref={card}
          onPointerMove={onCardMove}
          onPointerUp={onCardUp}
          onPointerCancel={onCardUp}
        >
          {/* ---- media */}
          {(inset || source.kind === 'create') && <div className="ct-backdrop" style={{ background: gradientCss(background ?? ['#e1306c', '#f77737']) }} />}
          {source.kind === 'photo' && url && (
            <img className={`composer-media ${inset ? 'ct-inset' : ''} ${source.boomerang ? 'ct-boomerang' : ''}`} style={{ filter: mediaFilter }} src={url} alt="Story preview" draggable={false} />
          )}
          {source.kind === 'layout' && (
            <div className={`ct-layout-media ${inset ? 'ct-inset' : ''}`} style={{ filter: mediaFilter }}>
              {LAYOUTS[source.layout].map(([x, y, w, h], i) => (
                <div key={i} className="ct-cell" style={{ left: `${x * 100}%`, top: `${y * 100}%`, width: `${w * 100}%`, height: `${h * 100}%` }}>
                  {cellUrls[i] && <img src={cellUrls[i]!} alt="" draggable={false} />}
                </div>
              ))}
            </div>
          )}

          {/* ---- creator layer */}
          <DrawingLayer strokes={drawings} live={liveStroke} />
          {stickers.map((s) => (
            <div
              key={s.id}
              data-ct={s.id}
              className={`ct-sticker edit kind-${s.kind} ${dragging === s.id ? 'dragging' : ''} ${dragging === s.id && trashHot ? 'doomed' : ''} ${editingText?.id === s.id ? 'hidden' : ''}`}
              style={{ left: `${s.x * 100}%`, top: `${s.y * 100}%`, transform: stickerTransform(s) }}
              onPointerDown={onItemDown(s.id)}
              onWheel={onWheel(s.id)}
            >
              <StickerBody s={s} mode="edit" meAvatar={avatarUrl} />
            </div>
          ))}
          {links.map((l) => (
            <div key={l.id} data-ct={l.id} style={{ display: 'contents' }}>
              <LinkStickerView text={l.text} box={l} onPointerDown={onItemDown(l.id)} />
            </div>
          ))}

          {/* ---- chrome */}
          {!panel && !dragging && (
            <>
              <button className="ct-close" onClick={() => (dirty ? setPanel({ t: 'discard' }) : onCancel())} aria-label="Discard"><span className="ct-rail-icon"><CloseIcon /></span></button>
              {!music && !suggestDismissed && (
                <div className="ct-suggested">
                  <button className="ct-suggested-main" onClick={() => setPanel({ t: 'clip', song: suggested })}>
                    <SongArt art={suggested.art} size={24} />
                    <span>{suggested.artist} · {suggested.title}</span>
                  </button>
                  <button className="ct-suggested-x" onClick={() => setSuggestDismissed(true)} aria-label="Dismiss suggested audio">×</button>
                  <small>Suggested audio</small>
                </div>
              )}
              <div className={`ct-rail ${railOpen ? 'open' : ''}`}>
                {visibleRail.map((r) => (
                  <button key={r.id} className="ct-rail-btn" onClick={r.on} aria-label={r.label}>
                    {railOpen && <span className="ct-rail-label">{r.label}</span>}
                    <span className="ct-rail-icon">{r.icon}</span>
                  </button>
                ))}
                <button className="ct-rail-btn" onClick={() => setRailOpen(!railOpen)} aria-label={railOpen ? 'Show fewer tools' : 'Show more tools'}>
                  <span className="ct-rail-icon ct-rail-pill"><ChevronIcon up={railOpen} /></span>
                </button>
                <UndoRedoButtons history={history} />
              </div>
              {(mentionsHidden.length > 0 || aiLabel || commentsOff) && (
                <div className="ct-flags">
                  {mentionsHidden.length > 0 && <span>@ {mentionsHidden.length} mentioned</span>}
                  {aiLabel && <span>AI info</span>}
                  {commentsOff && <span>Comments off</span>}
                </div>
              )}
              <input
                className="ct-caption"
                placeholder="Add a caption…"
                value={caption}
                maxLength={220}
                onChange={(e) => setCaption(e.target.value)}
                onKeyDown={(e) => e.stopPropagation()}
              />
            </>
          )}
          {dragging && <div className={`ct-trash ${trashHot ? 'hot' : ''}`} aria-hidden>🗑</div>}


          {/* ---- panels */}
          {panel?.t === 'draw' && (
            <>
              <div className="ct-draw-surface" onPointerDown={drawDown} />
              <DrawToolbar
                tool={brush} setTool={setBrush} color={brushColor} setColor={setBrushColor} size={brushSize} setSize={setBrushSize}
                canUndo={drawings.length > 0} onUndo={undoStroke} onDone={() => setPanel(null)}
              />
            </>
          )}
          {panel?.t === 'text' && (
            <TextEditor
              initial={editingText?.kind === 'text' ? (editingText as TextDraft) : newTextDraft()}
              onDone={(t) => finishText(t, panel.id)}
              onLocation={() => setPanel({ t: 'location' })}
            />
          )}
          {panel?.t === 'stickers' && <StickerTray onPick={pickFromTray} onClose={() => setPanel(null)} />}
          {panel?.t === 'edit' && (
            <StickerEditor
              initial={panel.data}
              onCancel={() => setPanel(null)}
              onDone={(d) => {
                if (panel.id) setStickers((l) => l.map((s) => (s.id === panel.id ? ({ ...s, ...d } as CreatorSticker) : s)))
                else add(d, 0.5, 0.45)
                setPanel(null)
              }}
            />
          )}
          {panel?.t === 'location' && pickers.location((name) => { add({ kind: 'location', name }, 0.5, 0.6); setPanel(null) }, () => setPanel(null))}
          {panel?.t === 'charity' && pickers.charity((org) => { add({ kind: 'donation', org }, 0.5, 0.6); setPanel(null) }, () => setPanel(null))}
          {panel?.t === 'highlight' && pickers.highlight((h) => { add({ kind: 'highlight', name: h.name, cover: h.cover }, 0.5, 0.6); setPanel(null) }, () => setPanel(null))}
          {panel?.t === 'person' && pickers.person(people, (p) => { add({ kind: 'mention', username: p.username }, 0.5, 0.6); setPanel(null) }, () => setPanel(null))}
          {panel?.t === 'emoji' && <EmojiPicker onPick={(emoji) => { add({ kind: 'emoji', emoji }, 0.5, 0.5); setPanel(null) }} onClose={() => setPanel(null)} />}
          {panel?.t === 'gifs' && <GifPicker onPick={(gif) => { add({ kind: 'gif', gif }, 0.5, 0.45); setPanel(null) }} onClose={() => setPanel(null)} />}
          {panel?.t === 'link' && (
            <div className="ct-overlay ct-link-sheet" onPointerDown={(e) => e.stopPropagation()}>
              <div className="ct-topbar"><button onClick={() => setPanel(null)} aria-label="Cancel"><CloseIcon size={22} /></button><b>Add link</b><button className="ct-done" disabled={!linkDraft.url.trim()} onClick={addLink}>✓</button></div>
              <label className="ct-field"><small>URL</small>
                <input autoFocus placeholder="https://example.com" value={linkDraft.url} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') addLink() }} onChange={(e) => setLinkDraft((d) => ({ ...d, url: e.target.value }))} />
              </label>
              <p className="ct-field-hint">People who view your story can tap the sticker to visit this link.</p>
              <label className="ct-field"><small>+ Customize sticker text</small>
                <input placeholder="Sticker text (optional)" maxLength={40} value={linkDraft.text} onKeyDown={(e) => e.stopPropagation()} onChange={(e) => setLinkDraft((d) => ({ ...d, text: e.target.value }))} />
              </label>
            </div>
          )}
          {panel?.t === 'audio' && <AudioPicker onChoose={(song) => setPanel({ t: 'clip', song })} onClose={() => setPanel(null)} />}
          {panel?.t === 'clip' && <ClipEditor song={panel.song} initial={music?.id === panel.song.id ? music : undefined} onDone={chooseMusic} onCancel={() => setPanel(null)} />}
          {panel?.t === 'mention' && <MentionSheet people={people} initial={mentionsHidden} onDone={(u) => { setMentionsHidden(u); setPanel(null) }} />}
          {panel?.t === 'background' && (
            <BackgroundBar
              value={background}
              allowNone={source.kind !== 'create'}
              onChange={(bg) => setBackground(bg ?? (source.kind === 'create' ? background : undefined))}
              onDone={() => setPanel(null)}
              onCancel={() => { setBackground(panel.prev); setPanel(null) }}
            />
          )}
          {panel?.t === 'more' && (
            <MoreMenu aiLabel={aiLabel} commentsOff={commentsOff} onToggleAi={() => setAiLabel(!aiLabel)} onToggleComments={() => setCommentsOff(!commentsOff)} onClose={() => setPanel(null)} />
          )}
          {panel?.t === 'share' && (
            <ShareSheet people={people} avatar={avatarUrl} closeFriendsCount={closeFriendsCount}
              onClose={() => setPanel(null)}
              onShare={(cf, sent) => { if (sent.length) flash(`Sent to ${sent.length}`); share(cf) }} />
          )}
          {panel?.t === 'discard' && <DiscardDialog onDiscard={onCancel} onSave={saveDraft} onKeep={() => setPanel(null)} />}
          {deletedToastKey > 0 && !panel && !dragging && (
            <DeletedToast key={deletedToastKey} onExpire={hideDeletedToast} onUndo={() => { hideDeletedToast(); history.undo() }} />
          )}
          {toast && <div className="ct-toast">{toast}</div>}
          <input ref={photoInput} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => onPhotoPicked(e.target.files?.[0])} />
        </div>

        <div className="ct-share-bar">
          <button className="ct-share-pill" onClick={() => share(false)} disabled={!!panel}>
            {avatarUrl ? <img src={avatarUrl} alt="" /> : <span className="ct-ring" />}
            <span className="ct-share-label">Your story</span>
          </button>
          <button className="ct-share-pill" onClick={() => share(true)} disabled={!!panel}>
            <span className="ct-cf-star">
              <svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true"><path fill="#fff" d="M12 1.8l3.1 6.6 7.1.9-5.2 5 1.3 7.1L12 18l-6.3 3.4L7 14.3l-5.2-5 7.1-.9z" /></svg>
            </span>
            <span className="ct-share-label">Close Friends</span>
          </button>
          <button className="ct-share-next" onClick={() => setPanel({ t: 'share' })} disabled={!!panel} aria-label="Share options">
            <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="#fff" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 12h15M13 5.5 19.5 12 13 18.5" /></svg>
          </button>
        </div>
      </div>
    </div>
  )
}


// ----------------------------------------------------------------------------- Download (1080x1920 PNG)
const loadImg = (src: string) => new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src })
function drawCover(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const s = Math.max(w / img.width, h / img.height)
  const sw = w / s
  const sh = h / s
  ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, x, y, w, h)
}
const FONT_CSS: Record<string, string> = {
  classic: '700 {s}px -apple-system, Helvetica, Arial', modern: '800 {s}px "Avenir Next Condensed", "Arial Narrow", sans-serif',
  signature: '400 {s}px "Snell Roundhand", "Brush Script MT", cursive', neon: '600 {s}px Futura, "Trebuchet MS", sans-serif',
  typewriter: '600 {s}px "Courier New", monospace', strong: 'italic 900 {s}px Impact, "Arial Black", sans-serif',
  editor: '600 {s}px Georgia, serif', poster: '700 {s}px Didot, "Bodoni 72", Georgia, serif',
}
async function renderDownload({ source, url, cellUrls, background, drawings, stickers }: {
  source: ComposeSource; url?: string; cellUrls: (string | null)[]; background?: string[]; drawings: Stroke[]; stickers: CreatorSticker[]
}) {
  const W = 1080
  const H = 1920
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')!
  const bg = background ?? (source.kind === 'create' ? source.background : undefined)
  if (bg) {
    const gr = ctx.createLinearGradient(0, 0, W * 0.35, H)
    bg.forEach((col, i) => gr.addColorStop(i / (bg.length - 1), col))
    ctx.fillStyle = gr
    ctx.fillRect(0, 0, W, H)
  }
  const inset = !!background && source.kind !== 'create'
  const [ix, iy, iw, ih] = inset ? [W * 0.08, H * 0.08, W * 0.84, H * 0.84] : [0, 0, W, H]
  if (source.kind !== 'create') ctx.filter = source.effect ? EFFECT_CSS[source.effect] ?? 'none' : 'none'
  if (source.kind === 'photo' && url) drawCover(ctx, await loadImg(url), ix, iy, iw, ih)
  if (source.kind === 'layout') {
    for (const [i, [x, y, w, h]] of LAYOUTS[source.layout].entries()) {
      if (cellUrls[i]) drawCover(ctx, await loadImg(cellUrls[i]!), ix + x * iw, iy + y * ih, w * iw, h * ih)
    }
  }
  ctx.filter = 'none'
  for (const s of drawings) {
    ctx.save()
    ctx.lineCap = s.tool === 'marker' ? 'square' : 'round'
    ctx.lineJoin = 'round'
    ctx.strokeStyle = s.tool === 'neon' ? '#fff' : s.color
    ctx.globalAlpha = s.tool === 'marker' ? 0.55 : 1
    ctx.lineWidth = s.size * W * (s.tool === 'marker' ? 1.6 : s.tool === 'neon' ? 0.7 : 1)
    if (s.tool === 'neon') { ctx.shadowColor = s.color; ctx.shadowBlur = s.size * W * 2.5 }
    ctx.beginPath()
    s.points.forEach(([x, y], i) => (i ? ctx.lineTo(x * W, y * H) : ctx.moveTo(x * W, y * H)))
    if (s.points.length === 1) ctx.lineTo(s.points[0][0] * W + 0.1, s.points[0][1] * H)
    ctx.stroke()
    ctx.restore()
  }
  for (const s of stickers) {
    if (s.kind !== 'text') continue
    const size = (s.size / 100) * W * s.scale
    ctx.save()
    ctx.translate(s.x * W, s.y * H)
    ctx.rotate((s.rot * Math.PI) / 180)
    ctx.font = (FONT_CSS[s.font] ?? FONT_CSS.classic).replace('{s}', String(Math.round(size)))
    ctx.textAlign = s.align
    ctx.textBaseline = 'middle'
    ctx.fillStyle = s.color
    if (s.effect === 'glow' || s.font === 'neon') { ctx.shadowColor = s.color; ctx.shadowBlur = size * 0.4 }
    const lines = s.text.split('\n')
    const ax = s.align === 'left' ? -W * 0.38 : s.align === 'right' ? W * 0.38 : 0
    lines.forEach((ln, i) => ctx.fillText(ln, ax, (i - (lines.length - 1) / 2) * size * 1.15))
    ctx.restore()
  }
  return await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('encode'))), 'image/png'))
}

