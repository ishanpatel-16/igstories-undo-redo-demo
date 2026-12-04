// Story camera: viewfinder + the left tool rail (Create, Boomerang, Layout, Effects, Hands-free), gallery,
// drafts, flash, flip, camera settings and the POST / STORY / INSTANTS / REEL switcher.
import { useEffect, useRef, useState } from 'react'
import type { ComposeDraft, ComposeSource } from '../components/StoryComposer'
import { ChevronIcon, CloseIcon } from '../components/Icons'
import { artColors, EFFECTS, GRADIENTS, LAYOUT_ORDER, LAYOUTS } from './creatorData'
import { Sheet, SearchBox, Toggle, type Person } from './panels'
import { EFFECT_CSS, gradientCss } from './render'
import { creatorSettings, useCreatorSettings, type CreatorSettings } from './settings'

type Mode = 'normal' | 'create' | 'boomerang' | 'layout' | 'handsfree'

async function frameToFile(video: HTMLVideoElement, mirror: boolean) {
  const W = 1080
  const H = 1920
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')!
  const vw = video.videoWidth
  const vh = video.videoHeight
  const s = Math.max(W / vw, H / vh)
  if (mirror) {
    ctx.translate(W, 0)
    ctx.scale(-1, 1)
  }
  ctx.drawImage(video, (vw - W / s) / 2, (vh - H / s) / 2, W / s, H / s, 0, 0, W, H)
  const blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('capture'))), 'image/jpeg', 0.92))
  return new File([blob], `camera-${Date.now()}.jpg`, { type: 'image/jpeg' })
}

export function StoryCamera({
  drafts,
  people,
  onClose,
  onCompose,
  onOpenDraft,
}: {
  drafts: ComposeDraft[]
  people: Person[]
  onClose: () => void
  onCompose: (s: ComposeSource) => void
  onOpenDraft: (d: ComposeDraft) => void
}) {
  const settings = useCreatorSettings()
  const [mode, setMode] = useState<Mode>('normal')
  const [railOpen, setRailOpen] = useState(false)
  const [facing, setFacing] = useState<'user' | 'environment'>(settings.defaultFront ? 'user' : 'environment')
  const [camError, setCamError] = useState<string | null>(null)
  const [flashOn, setFlashOn] = useState(false)
  const [flashing, setFlashing] = useState(false)
  const [effect, setEffect] = useState<string | null>(null)
  const [recent, setRecent] = useState<string[]>(['golden', 'noir'])
  const [bg, setBg] = useState(0)
  const [layout, setLayout] = useState('2x2')
  const [cells, setCells] = useState<(File | null)[]>([])
  const [cellUrls, setCellUrls] = useState<(string | null)[]>([])
  const [gridPicker, setGridPicker] = useState(false)
  const [countdown, setCountdown] = useState<number | null>(null)
  const [sheet, setSheet] = useState<null | 'effects' | 'settings' | 'drafts'>(null)
  const [toast, setToast] = useState<string | null>(null)
  const video = useRef<HTMLVideoElement>(null)
  const gallery = useRef<HTMLInputElement>(null)
  const galleryTarget = useRef<number | null>(null) // layout cell being filled from the gallery
  const [boomBusy, setBoomBusy] = useState(false)

  const flash = (m: string) => {
    setToast(m)
    window.setTimeout(() => setToast(null), 2000)
  }

  // ---- camera stream (not in Create mode)
  useEffect(() => {
    if (mode === 'create') return
    let stream: MediaStream | null = null
    let dead = false
    if (!navigator.mediaDevices?.getUserMedia) {
      setCamError('Camera not available in this browser')
      return
    }
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: facing, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false })
      .then((s) => {
        if (dead) return s.getTracks().forEach((t) => t.stop())
        stream = s
        setCamError(null)
        if (video.current) video.current.srcObject = s
      })
      .catch((e: Error) => setCamError(e.name === 'NotAllowedError' ? 'Camera access is off' : 'No camera found'))
    return () => {
      dead = true
      stream?.getTracks().forEach((t) => t.stop())
    }
  }, [facing, mode])

  useEffect(() => {
    const us = cells.map((c) => (c ? URL.createObjectURL(c) : null))
    setCellUrls(us)
    return () => us.forEach((u) => u && URL.revokeObjectURL(u))
  }, [cells])

  const layoutCells = LAYOUTS[layout]
  const nextCell = Array.from({ length: layoutCells.length }, (_, i) => i).find((i) => !cells[i]) ?? -1

  const capture = async (): Promise<File | null> => {
    const v = video.current
    if (!v || camError || !v.videoWidth) {
      gallery.current?.click()
      return null
    }
    if (flashOn) {
      setFlashing(true)
      window.setTimeout(() => setFlashing(false), 260)
    }
    return frameToFile(v, facing === 'user')
  }

  const fillCell = (i: number, f: File) => setCells((c) => {
    const n = [...c]
    n[i] = f
    return n
  })

  const shutter = async () => {
    if (mode === 'create') return onCompose({ kind: 'create', background: GRADIENTS[bg] })
    if (mode === 'handsfree') {
      if (countdown !== null) return setCountdown(null)
      setCountdown(3)
      return
    }
    if (mode === 'layout') {
      if (nextCell < 0) return
      galleryTarget.current = nextCell
      const f = await capture()
      if (f) fillCell(nextCell, f)
      return
    }
    if (mode === 'boomerang') setBoomBusy(true)
    const f = await capture()
    if (mode === 'boomerang') window.setTimeout(() => setBoomBusy(false), 900)
    if (f) window.setTimeout(() => onCompose({ kind: 'photo', file: f, boomerang: mode === 'boomerang', effect: effect ?? undefined }), mode === 'boomerang' ? 900 : 0)
  }

  // hands-free: 3-2-1 then capture
  useEffect(() => {
    if (countdown === null) return
    if (countdown === 0) {
      setCountdown(null)
      capture().then((f) => f && onCompose({ kind: 'photo', file: f, effect: effect ?? undefined }))
      return
    }
    const t = window.setTimeout(() => setCountdown(countdown - 1), 800)
    return () => window.clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [countdown])

  const onGallery = (f?: File) => {
    if (gallery.current) gallery.current.value = ''
    if (!f) return
    if (mode === 'layout') {
      const i = galleryTarget.current ?? nextCell
      if (i >= 0) fillCell(i, f)
      galleryTarget.current = null
      return
    }
    onCompose({ kind: 'photo', file: f, boomerang: mode === 'boomerang', effect: effect ?? undefined })
  }

  const pickEffect = (id: string | null) => {
    setEffect(id)
    if (id) setRecent((r) => [id, ...r.filter((x) => x !== id)].slice(0, 2))
    setSheet(null)
  }

  const rail: { id: Mode | 'effects'; label: string; icon: string; badge?: string }[] = [
    { id: 'create', label: 'Create', icon: 'Aa' },
    { id: 'boomerang', label: 'Boomerang', icon: '∞' },
    { id: 'layout', label: 'Layout', icon: '◫' },
    { id: 'effects', label: 'Effects', icon: '✦', badge: 'NEW' },
    { id: 'handsfree', label: 'Hands-free', icon: '◉' },
  ]
  const chooseRail = (id: Mode | 'effects') => {
    setRailOpen(false)
    if (id === 'effects') return setSheet('effects')
    setMode(mode === id ? 'normal' : id)
    if (id === 'layout') setCells([])
  }
  const modeIcon = rail.find((r) => r.id === mode)
  const filter = effect ? EFFECT_CSS[effect] : undefined
  const latestDraft = drafts[drafts.length - 1]

  return (
    <div className="composer ct-camera-wrap" role="dialog" aria-label="Story camera">
      <div className="ct-column">
        <div className={`composer-card ct-camera tools-${settings.toolsSide}`}>
          {/* viewfinder */}
          {mode === 'create' ? (
            <div className="ct-backdrop" style={{ background: gradientCss(GRADIENTS[bg]) }}>
              <div className="ct-create-hint">Tap to type</div>
            </div>
          ) : (
            <>
              <video ref={video} className={`ct-viewfinder ${facing === 'user' ? 'mirror' : ''}`} style={{ filter }} autoPlay playsInline muted />
              {camError && (
                <div className="ct-cam-error">
                  <b>{camError}</b>
                  <span>Use the gallery to pick a photo, or allow camera access in your browser.</span>
                </div>
              )}
            </>
          )}
          {mode === 'layout' && (
            <div className="ct-layout-grid" style={{ filter }}>
              {layoutCells.map(([x, y, w, h], i) => (
                <button
                  key={i}
                  className={`ct-layout-cell ${i === nextCell ? 'next' : ''}`}
                  style={{ left: `${x * 100}%`, top: `${y * 100}%`, width: `${w * 100}%`, height: `${h * 100}%` }}
                  onClick={() => { galleryTarget.current = i; gallery.current?.click() }}
                  aria-label={`Layout cell ${i + 1}`}
                >
                  {cellUrls[i] && <img src={cellUrls[i]!} alt="" />}
                </button>
              ))}
            </div>
          )}
          {flashing && <div className="ct-flash" />}
          {boomBusy && <div className="ct-boom-busy">∞</div>}
          {countdown !== null && countdown > 0 && <div className="ct-countdown-big">{countdown}</div>}

          {/* top bar */}
          <div className="ct-cam-top">
            {railOpen ? (
              <button onClick={() => setRailOpen(false)} aria-label="Collapse tools">⇆</button>
            ) : (
              <button onClick={onClose} aria-label="Close camera"><CloseIcon size={26} /></button>
            )}
            {mode !== 'create' && <button className={flashOn ? 'on' : ''} onClick={() => setFlashOn(!flashOn)} aria-label={flashOn ? 'Flash on' : 'Flash off'}>{flashOn ? '⚡' : <span className="ct-noflash">⚡</span>}</button>}
            <button onClick={() => setSheet('settings')} aria-label="Camera settings">⚙</button>
          </div>

          {/* tool rail */}
          <div className={`ct-cam-rail ${railOpen ? 'open' : ''}`}>
            {mode !== 'normal' && !railOpen && modeIcon ? (
              <>
                <button className="ct-mode-chip" onClick={() => setMode('normal')} aria-label={`Exit ${modeIcon.label}`}>
                  <span>{modeIcon.icon}</span><em>×</em>
                </button>
                {mode === 'layout' && (
                  <button className="ct-cam-rail-btn" onClick={() => setGridPicker(!gridPicker)}><span className="ct-cam-icon">⊞</span><span className="ct-cam-label">Change grid</span></button>
                )}
                {mode === 'create' && (
                  <button className="ct-cam-rail-btn" onClick={() => setBg((bg + 1) % GRADIENTS.length)}><span className="ct-cam-icon">◐</span><span className="ct-cam-label">Background</span></button>
                )}
              </>
            ) : (
              (railOpen ? rail : rail.slice(0, 4)).map((r) => (
                <button key={r.id} className="ct-cam-rail-btn" onClick={() => chooseRail(r.id)}>
                  <span className="ct-cam-icon">{r.icon}</span>
                  {railOpen && <span className="ct-cam-label">{r.badge && <small>{r.badge}</small>}{r.label}</span>}
                </button>
              ))
            )}
            {(mode === 'normal' || railOpen) && (
              <button className="ct-cam-rail-btn" onClick={() => setRailOpen(!railOpen)}>
                <span className="ct-cam-icon"><ChevronIcon size={20} up={railOpen} /></span>{railOpen && <span className="ct-cam-label">Close</span>}
              </button>
            )}
            {gridPicker && mode === 'layout' && (
              <div className="ct-grid-picker">
                {LAYOUT_ORDER.map((id) => (
                  <button key={id} className={layout === id ? 'sel' : ''} onClick={() => { setLayout(id); setCells([]); setGridPicker(false) }} aria-label={`Grid ${id}`}>
                    <span className="ct-grid-glyph">{LAYOUTS[id].map(([x, y, w, h], i) => <i key={i} style={{ left: `${x * 100}%`, top: `${y * 100}%`, width: `${w * 100}%`, height: `${h * 100}%` }} />)}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* shutter row */}
          <div className="ct-shutter-row">
            {mode === 'layout' && cells.some(Boolean) && (
              <button className="ct-layout-undo" onClick={() => setCells((c) => { const n = [...c]; const last = n.map((x, i) => (x ? i : -1)).filter((i) => i >= 0).pop(); if (last !== undefined) n[last] = null; return n })} aria-label="Remove last photo">⌫</button>
            )}
            <button className={`ct-shutter mode-${mode} ${countdown !== null ? 'counting' : ''}`} onClick={shutter} aria-label="Capture">
              {mode === 'create' ? 'Aa' : mode === 'boomerang' ? '∞' : mode === 'layout' ? '◫' : mode === 'handsfree' ? (countdown !== null ? '■' : '●') : ''}
            </button>
            {mode === 'layout' && cells.some(Boolean) ? (
              <button className="ct-layout-done" onClick={() => onCompose({ kind: 'layout', layout, cells: layoutCells.map((_, i) => cells[i] ?? null), effect: effect ?? undefined })} aria-label="Done">✓</button>
            ) : mode !== 'create' ? (
              <div className="ct-effect-bubbles">
                {recent.map((id) => {
                  const e = EFFECTS.find((x) => x.id === id)!
                  return (
                    <button key={id} className={`ct-effect-bubble ${effect === id ? 'sel' : ''}`} style={{ background: gradientCss(artColors(e.swatch), 135) }}
                      onClick={() => setEffect(effect === id ? null : id)} aria-label={e.name} title={e.name} />
                  )
                })}
              </div>
            ) : null}
          </div>
          {effect && mode !== 'create' && (
            <button className="ct-effect-name" onClick={() => setEffect(null)}>{EFFECTS.find((e) => e.id === effect)?.name} ×</button>
          )}

          {sheet === 'effects' && <EffectsSheet current={effect} onPick={pickEffect} onClose={() => setSheet(null)} />}
          {sheet === 'settings' && <CameraSettings people={people} onClose={() => setSheet(null)} />}
          {sheet === 'drafts' && (
            <Sheet onClose={() => setSheet(null)} label="Drafts">
              <div className="ct-sheet-title">Drafts</div>
              <div className="ct-list">
                {[...drafts].reverse().map((d) => (
                  <button key={d.savedAt} className="ct-list-row" onClick={() => onOpenDraft(d)}>
                    <span className="ct-row-cover" style={{ background: d.source.kind === 'create' ? gradientCss(d.source.background, 135) : '#333' }}>{d.source.kind === 'create' ? 'Aa' : d.source.kind === 'layout' ? '◫' : '🖼'}</span>
                    <span className="ct-row-text"><b>{d.stickers.length + d.links.length} stickers · {d.drawings.length} drawings</b><small>Saved {new Date(d.savedAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</small></span>
                  </button>
                ))}
              </div>
            </Sheet>
          )}
          {toast && <div className="ct-toast">{toast}</div>}
          <input ref={gallery} type="file" accept="image/jpeg,image/png,image/webp" hidden data-testid="story-upload" onChange={(e) => onGallery(e.target.files?.[0])} />
        </div>

        <div className="ct-cam-bottom">
          <button className="ct-gallery" onClick={() => { galleryTarget.current = null; gallery.current?.click() }} aria-label="Gallery">
            <span className="ct-gallery-thumb" />
          </button>
          {latestDraft && <button className="ct-drafts" onClick={() => setSheet('drafts')}>Drafts · {drafts.length}</button>}
          <div className="ct-mode-tabs">
            {['POST', 'STORY', 'INSTANTS', 'REEL'].map((m) => (
              <button key={m} className={m === 'STORY' ? 'sel' : ''} onClick={() => m !== 'STORY' && flash(`${m[0] + m.slice(1).toLowerCase()} isn't part of this demo`)}>{m}</button>
            ))}
          </div>
          <button className="ct-flip" onClick={() => setFacing(facing === 'user' ? 'environment' : 'user')} aria-label="Flip camera">⟲</button>
        </div>
      </div>
    </div>
  )
}

const EFFECT_TABS = [['foryou', 'For You'], ['spotlight', 'Spotlight'], ['personalized', 'Personalized'], ['film', 'Film effects']] as const

function EffectsSheet({ current, onPick, onClose }: { current: string | null; onPick: (id: string | null) => void; onClose: () => void }) {
  const [q, setQ] = useState('')
  const [tab, setTab] = useState<(typeof EFFECT_TABS)[number][0] | 'saved'>('foryou')
  const [saved, setSaved] = useState<string[]>([])
  const list = EFFECTS.filter((e) => (q ? (e.name + e.creator).toLowerCase().includes(q.toLowerCase()) : tab === 'saved' ? saved.includes(e.id) : e.tabs.includes(tab)))
  return (
    <Sheet onClose={onClose} tall label="Effects">
      <div className="ct-sheet-pad"><SearchBox value={q} onChange={setQ} placeholder="Search effects" /></div>
      <div className="ct-tabs">
        <button className={tab === 'saved' ? 'sel' : ''} onClick={() => setTab('saved')} aria-label="Saved effects">🔖</button>
        {EFFECT_TABS.map(([id, label]) => <button key={id} className={tab === id ? 'sel' : ''} onClick={() => setTab(id)}>{label}</button>)}
      </div>
      <div className="ct-effect-grid">
        {current && <button className="ct-effect-tile none" onClick={() => onPick(null)}><span>No effect</span></button>}
        {list.map((e) => (
          <div key={e.id} className={`ct-effect-tile ${current === e.id ? 'sel' : ''}`}>
            <button className="ct-effect-art" style={{ background: gradientCss(artColors(e.swatch), 150) }} onClick={() => onPick(e.id)}>
              <span className="ct-effect-face">☺</span>
            </button>
            <button className={`ct-effect-save ${saved.includes(e.id) ? 'on' : ''}`} onClick={() => setSaved((s) => (s.includes(e.id) ? s.filter((x) => x !== e.id) : [...s, e.id]))} aria-label="Save effect">🔖</button>
            <b>{e.name}</b><small>{e.creator}</small>
          </div>
        ))}
        {!list.length && <p className="ct-empty">{tab === 'saved' ? 'Effects you save will show up here' : 'No effects found'}</p>}
      </div>
    </Sheet>
  )
}

// ----------------------------------------------------------------------------- Camera settings
function Radio({ on }: { on: boolean }) {
  return <span className={`ct-radio ${on ? 'on' : ''}`} />
}

function CameraSettings({ people, onClose }: { people: Person[]; onClose: () => void }) {
  const s = useCreatorSettings()
  const set = (p: Partial<CreatorSettings>) => creatorSettings.set(p)
  const [page, setPage] = useState<'root' | 'story' | 'reels' | 'live' | 'hide' | 'cf' | 'comments'>('root')
  const back = page === 'hide' || page === 'cf' || page === 'comments' ? 'story' : 'root'
  const title = { root: 'Camera settings', story: 'Story', reels: 'Reels', live: 'Live', hide: 'Hide story from', cf: 'Close friends', comments: 'Allow comments' }[page]
  const toggleIn = (key: 'hideFrom' | 'closeFriends', u: string) =>
    set({ [key]: s[key].includes(u) ? s[key].filter((x) => x !== u) : [...s[key], u] } as Partial<CreatorSettings>)
  return (
    <div className="ct-overlay ct-settings" onPointerDown={(e) => e.stopPropagation()}>
      <div className="ct-settings-head">
        {page === 'root' ? <span /> : <button className="ct-back" onClick={() => setPage(back)} aria-label="Back">‹</button>}
        <b>{title}</b>
        {page === 'root' ? <button className="ct-check" onClick={onClose} aria-label="Done">✓</button> : <span />}
      </div>
      <div className="ct-settings-body">
        {page === 'root' && (
          <>
            <button className="ct-set-link" onClick={() => setPage('story')}><span>⊕</span>Story<em>›</em></button>
            <button className="ct-set-link" onClick={() => setPage('reels')}><span>▶</span>Reels<em>›</em></button>
            <button className="ct-set-link" onClick={() => setPage('live')}><span>((•))</span>Live<em>›</em></button>
            <h4>Controls</h4>
            <div className="ct-set-row"><span>Default to front camera</span><Toggle on={s.defaultFront} onChange={(v) => set({ defaultFront: v })} /></div>
            <div className="ct-set-row col"><span>Camera tools</span><small>Choose which side of the screen you want your camera toolbar to be on.</small></div>
            <button className="ct-set-row" onClick={() => set({ toolsSide: 'left' })}><span>Left side</span><Radio on={s.toolsSide === 'left'} /></button>
            <button className="ct-set-row" onClick={() => set({ toolsSide: 'right' })}><span>Right side</span><Radio on={s.toolsSide === 'right'} /></button>
            <h4>Camera roll</h4>
            <div className="ct-set-row"><span>Allow access</span><Toggle on={s.cameraRoll} onChange={(v) => set({ cameraRoll: v })} /></div>
            <small className="ct-set-note">Allow Instagram to suggest stories and posts from photos and videos on your device camera roll. (Demo setting — nothing is read.)</small>
          </>
        )}
        {page === 'story' && (
          <>
            <h4>Viewing</h4>
            <button className="ct-set-link" onClick={() => setPage('hide')}><div><b>Hide story from</b><small>Hide your story and live videos from specific people.</small></div><em>{s.hideFrom.length} people ›</em></button>
            <button className="ct-set-link" onClick={() => setPage('cf')}><div><b>Close friends</b><small>Share your story only with specific people.</small></div><em>{s.closeFriends.length} {s.closeFriends.length === 1 ? 'person' : 'people'} ›</em></button>
            <h4>Replying</h4>
            <div className="ct-set-row col"><span>Allow message replies</span><small>Choose who can reply to your story.</small></div>
            {([['everyone', 'Your followers'], ['following', 'Followers you follow back'], ['off', 'Off']] as const).map(([v, l]) => (
              <button key={v} className="ct-set-row" onClick={() => set({ replies: v })}><span>{l}</span><Radio on={s.replies === v} /></button>
            ))}
            <h4>Commenting</h4>
            <button className="ct-set-link" onClick={() => setPage('comments')}><div><b>Allow comments</b><small>Choose who can leave comments on your story.</small></div><em>›</em></button>
            <h4>Saving</h4>
            <div className="ct-set-row"><span>Save story to camera roll</span><Toggle on={s.saveToRoll} onChange={(v) => set({ saveToRoll: v })} /></div>
            <div className="ct-set-row"><span>Save story to archive</span><Toggle on={s.saveToArchive} onChange={(v) => set({ saveToArchive: v })} /></div>
            <h4>Sharing</h4>
            <div className="ct-set-row"><span>Allow sharing to messages</span><Toggle on={s.allowMessageShares} onChange={(v) => set({ allowMessageShares: v })} /></div>
            <div className="ct-set-row"><span>Share your story to other apps</span><Toggle on={s.shareToOtherApps} onChange={(v) => set({ shareToOtherApps: v })} /></div>
          </>
        )}
        {(page === 'hide' || page === 'cf') && (
          <PeopleToggleList people={people} selected={page === 'hide' ? s.hideFrom : s.closeFriends} onToggle={(u) => toggleIn(page === 'hide' ? 'hideFrom' : 'closeFriends', u)} />
        )}
        {page === 'comments' && ([['everyone', 'Everyone'], ['following', 'People you follow'], ['off', 'Off']] as const).map(([v, l]) => (
          <button key={v} className="ct-set-row" onClick={() => set({ comments: v })}><span>{l}</span><Radio on={s.comments === v} /></button>
        ))}
        {page === 'reels' && (
          <>
            <h4>Default duration</h4>
            {([15, 30, 60] as const).map((d) => (
              <button key={d} className="ct-set-row" onClick={() => set({ reelsDefaultDuration: d })}><span>{d} seconds</span><Radio on={s.reelsDefaultDuration === d} /></button>
            ))}
          </>
        )}
        {page === 'live' && (
          <div className="ct-set-row"><span>Allow requests to join your live</span><Toggle on={s.liveRequests} onChange={(v) => set({ liveRequests: v })} /></div>
        )}
      </div>
    </div>
  )
}

function PeopleToggleList({ people, selected, onToggle }: { people: Person[]; selected: string[]; onToggle: (u: string) => void }) {
  const [q, setQ] = useState('')
  return (
    <>
      <div className="ct-sheet-pad"><SearchBox value={q} onChange={setQ} /></div>
      {people.filter((p) => !q || (p.username + p.full_name).toLowerCase().includes(q.toLowerCase())).map((p) => (
        <button key={p.username} className="ct-list-row" onClick={() => onToggle(p.username)}>
          <img className="ct-row-avatar" src={p.avatar} alt="" />
          <span className="ct-row-text"><b>{p.full_name || p.username}</b><small>{p.username}</small></span>
          <span className={`ct-radio square ${selected.includes(p.username) ? 'on' : ''}`} />
        </button>
      ))}
    </>
  )
}
