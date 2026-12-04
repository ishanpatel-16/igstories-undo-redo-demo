// Story editor panels: everything the right-hand tool rail opens (Text, Stickers, Audio, Mention,
// Background, Draw, More) plus the sticker editors, the share sheet and the discard dialog.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  artColors, CHARITIES, defaultSticker, EMOJIS, FEATURED_SONGS, FONTS, GIFS, GRADIENTS, HASHTAGS, HIGHLIGHTS,
  PALETTE, PLACES, songById, SONGS, STICKER_CHIPS, TEXT_PRESETS,
  type BrushTool, type CreatorMusic, type CreatorSticker, type MusicStyle, type Song, type StickerData, type StickerKind,
  type TextAlign, type TextBg, type TextEffect, type TextFont,
} from './creatorData'
import { gradientCss, StickerBody, textStyle } from './render'

export interface Person { username: string; full_name: string; avatar: string }

const stopAll = { onPointerDown: (e: { stopPropagation: () => void }) => e.stopPropagation(), onClick: (e: { stopPropagation: () => void }) => e.stopPropagation() }

// ----------------------------------------------------------------------------- small shared bits
export function Sheet({ children, onClose, tall, label }: { children: ReactNode; onClose: () => void; tall?: boolean; label: string }) {
  return (
    <div className="ct-sheet-backdrop" onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); if (e.target === e.currentTarget) onClose() }}>
      <div className={`ct-sheet ${tall ? 'tall' : ''}`} role="dialog" aria-label={label}>
        <div className="sheet-grabber" />
        {children}
      </div>
    </div>
  )
}

export function SearchBox({ value, onChange, placeholder = 'Search' }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <label className="ct-search">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} onKeyDown={(e) => e.stopPropagation()} />
    </label>
  )
}

export function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label?: string }) {
  return <button className={`ct-toggle ${on ? 'on' : ''}`} role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}><span /></button>
}

/** Eyedropper + swatches, paged like the app (3 pages of 9). */
export function Palette({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  const [page, setPage] = useState(0)
  const pick = async () => {
    const ED = (window as unknown as { EyeDropper?: new () => { open(): Promise<{ sRGBHex: string }> } }).EyeDropper
    if (ED) {
      try { onChange((await new ED().open()).sRGBHex) } catch { /* cancelled */ }
    } else {
      const all = PALETTE.flat()
      onChange(all[Math.floor(Math.random() * all.length)])
    }
  }
  return (
    <div className="ct-palette">
      <div className="ct-palette-row" onWheel={(e) => setPage((p) => (p + (e.deltaY > 0 ? 1 : 2)) % 3)}>
        <button className="ct-eyedrop" onClick={pick} aria-label="Eyedropper">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#000" strokeWidth="2"><path d="m14 7 3 3M5 19l1-4 8.5-8.5a2.1 2.1 0 0 1 3 3L9 18z" /></svg>
        </button>
        {PALETTE[page].map((c) => (
          <button key={c} className={`ct-swatch ${value.toLowerCase() === c ? 'sel' : ''}`} style={{ background: c }} onClick={() => onChange(c)} aria-label={c} />
        ))}
      </div>
      <div className="ct-dots">{[0, 1, 2].map((i) => <button key={i} className={i === page ? 'on' : ''} onClick={() => setPage(i)} aria-label={`Colours page ${i + 1}`} />)}</div>
    </div>
  )
}

// ----------------------------------------------------------------------------- Text
export type TextDraft = Extract<StickerData, { kind: 'text' }>
export const newTextDraft = (): TextDraft => ({ kind: 'text', text: '', font: 'classic', color: '#ffffff', align: 'center', bg: 'none', effect: 'none', animate: false, size: 8 })

const ALIGNS: TextAlign[] = ['center', 'left', 'right']
const BGS: TextBg[] = ['none', 'solid', 'soft']
const EFFECTS: TextEffect[] = ['none', 'outline', 'glow', 'shadow']
const next = <T,>(arr: T[], v: T) => arr[(arr.indexOf(v) + 1) % arr.length]

export function TextEditor({ initial, onDone, onLocation }: { initial: TextDraft; onDone: (t: TextDraft) => void; onLocation: () => void }) {
  const [t, setT] = useState<TextDraft>(initial)
  const [tab, setTab] = useState<'font' | 'color'>('font')
  const [preset, setPreset] = useState(0)
  const ref = useRef<HTMLTextAreaElement>(null)
  useEffect(() => ref.current?.focus(), [])
  const set = (p: Partial<TextDraft>) => setT((x) => ({ ...x, ...p }))
  const autoSize = () => {
    const el = ref.current
    if (el) { el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px` }
  }
  useEffect(autoSize, [t.text, t.size, t.font])
  return (
    <div className="ct-overlay ct-text-editor" {...stopAll}>
      <div className="ct-topbar"><span /><button className="ct-done" onClick={() => onDone(t)}>Done</button></div>
      <input
        className="ct-size-slider" type="range" min={4} max={16} step={0.2} value={t.size} aria-label="Text size"
        onChange={(e) => set({ size: +e.target.value })}
      />
      <div className="ct-text-stage">
        <textarea
          ref={ref}
          rows={1}
          className={`ct-text font-${t.font} ${t.bg !== 'none' ? 'has-bg' : ''} ${t.animate ? 'animate' : ''}`}
          style={{ ...textStyle(t), background: textStyle(t).background ?? 'transparent' }}
          value={t.text}
          placeholder=""
          maxLength={200}
          onChange={(e) => set({ text: e.target.value })}
          onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') onDone(t) }}
        />
      </div>
      <div className="ct-text-bottom">
        {tab === 'font' ? (
          <div className="ct-font-row">
            {FONTS.map((f) => (
              <button key={f.id} className={`ct-font-chip font-${f.id} ${t.font === f.id ? 'sel' : ''}`} onClick={() => set({ font: f.id as TextFont })}>{f.label}</button>
            ))}
          </div>
        ) : (
          <Palette value={t.color} onChange={(color) => set({ color })} />
        )}
        <div className="ct-text-tools">
          <button className={tab === 'font' ? 'sel' : ''} onClick={() => setTab('font')} aria-label="Font">Aa</button>
          <button className={tab === 'color' ? 'sel' : ''} onClick={() => setTab('color')} aria-label="Colour"><span className="ct-wheel" /></button>
          <button className={t.animate ? 'sel' : ''} onClick={() => set({ animate: !t.animate })} aria-label="Animate text"><i>//A</i></button>
          <button className={t.effect !== 'none' ? 'sel' : ''} onClick={() => set({ effect: next(EFFECTS, t.effect) })} aria-label={`Text effect: ${t.effect}`}><span className="ct-outline-a">A</span></button>
          <button onClick={() => set({ align: next(ALIGNS, t.align) })} aria-label={`Align ${t.align}`}><AlignIcon a={t.align} /></button>
          <button className={t.bg !== 'none' ? 'sel' : ''} onClick={() => set({ bg: next(BGS, t.bg) })} aria-label={`Background: ${t.bg}`}><span className="ct-boxed-a">A</span></button>
          <button
            onClick={() => { const p = TEXT_PRESETS[preset % TEXT_PRESETS.length]; setPreset(preset + 1); set(p) }}
            aria-label="AI text styles"
          >A<sup>✦</sup></button>
        </div>
        <div className="ct-text-actions">
          <button onClick={() => set({ text: t.text + (t.text && !t.text.endsWith(' ') ? ' @' : '@') })}>@ Mention</button>
          <span />
          <button onClick={onLocation}>📍 Location</button>
        </div>
      </div>
    </div>
  )
}

function AlignIcon({ a }: { a: TextAlign }) {
  const rows = a === 'left' ? ['M3 5h14', 'M3 10h9', 'M3 15h12'] : a === 'right' ? ['M3 5h14', 'M8 10h9', 'M5 15h12'] : ['M3 5h14', 'M5 10h10', 'M4 15h12']
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      {rows.map((d) => <path key={d} d={d} />)}
    </svg>
  )
}

// ----------------------------------------------------------------------------- Sticker tray
export type TrayPick = StickerKind | 'link' | 'gifs'

export function StickerTray({ onPick, onClose }: { onPick: (k: TrayPick) => void; onClose: () => void }) {
  const [q, setQ] = useState('')
  const chips = STICKER_CHIPS.filter((c) => !q || (c.label || c.kind).toLowerCase().includes(q.toLowerCase()))
  return (
    <Sheet onClose={onClose} tall label="Stickers">
      <div className="ct-sheet-pad"><SearchBox value={q} onChange={setQ} /></div>
      <div className="ct-chip-grid">
        {chips.map((c) => (
          <button key={c.kind} className={`ct-tray-chip ${!c.label ? 'emoji-only' : ''} ${c.kind === 'slider' ? 'slider' : ''}`} onClick={() => onPick(c.kind)}>
            <span className="ct-chip-icon" style={{ color: c.color }}>{c.icon}</span>
            {c.kind === 'slider' && <span className="ct-chip-slider" />}
            {c.label && <span>{c.label}</span>}
          </button>
        ))}
      </div>
      {!q && (
        <div className="ct-tray-cards">
          <button className="ct-tray-card" onClick={() => onPick('cutout')}>
            <div className="ct-card-art cutouts">✂️<span>🧍</span><span>🧍‍♀️</span></div><b>Cutouts</b>
          </button>
          <button className="ct-tray-card" onClick={() => onPick('gifs')}>
            <div className="ct-card-art gifs">{GIFS.slice(0, 4).map((g) => <span key={g.id} className={`anim-${g.anim}`}>{g.emoji}</span>)}</div><b>GIFs</b>
          </button>
          <button className="ct-tray-card" onClick={() => onPick('time')}>
            <div className="ct-card-art time">{new Date().toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</div><b>Time</b>
          </button>
        </div>
      )}
    </Sheet>
  )
}

/** Generic list picker sheet (Location, mention sticker, Donation, Highlight). */
export function ListPicker<T>({
  title, items, render, keyOf, filter, onPick, onClose, placeholder,
}: {
  title: string; items: T[]; render: (t: T) => ReactNode; keyOf: (t: T) => string; filter: (t: T, q: string) => boolean
  onPick: (t: T) => void; onClose: () => void; placeholder?: string
}) {
  const [q, setQ] = useState('')
  return (
    <Sheet onClose={onClose} tall label={title}>
      <div className="ct-sheet-title">{title}</div>
      <div className="ct-sheet-pad"><SearchBox value={q} onChange={setQ} placeholder={placeholder} /></div>
      <div className="ct-list">
        {items.filter((t) => !q || filter(t, q.toLowerCase())).map((t) => (
          <button key={keyOf(t)} className="ct-list-row" onClick={() => onPick(t)}>{render(t)}</button>
        ))}
      </div>
    </Sheet>
  )
}

export const pickers = {
  location: (onPick: (name: string) => void, onClose: () => void) => (
    <ListPicker title="Location" items={PLACES} keyOf={(p) => p} filter={(p, q) => p.toLowerCase().includes(q)} onPick={onPick} onClose={onClose} placeholder="Search locations"
      render={(p) => <><span className="ct-row-icon">📍</span><span className="ct-row-text"><b>{p}</b><small>Atlanta, Georgia</small></span></>} />
  ),
  charity: (onPick: (name: string) => void, onClose: () => void) => (
    <ListPicker title="Choose a nonprofit" items={CHARITIES} keyOf={(p) => p} filter={(p, q) => p.toLowerCase().includes(q)} onPick={onPick} onClose={onClose}
      render={(p) => <><span className="ct-row-icon">♡</span><span className="ct-row-text"><b>{p}</b><small>Nonprofit organization · demo</small></span></>} />
  ),
  highlight: (onPick: (h: { name: string; cover: string }) => void, onClose: () => void) => (
    <ListPicker title="Highlights" items={HIGHLIGHTS} keyOf={(h) => h.name} filter={(h, q) => h.name.toLowerCase().includes(q)} onPick={onPick} onClose={onClose}
      render={(h) => <><span className="ct-row-cover" style={{ background: gradientCss(artColors(h.cover), 135) }} /><span className="ct-row-text"><b>{h.name}</b></span></>} />
  ),
  person: (people: Person[], onPick: (p: Person) => void, onClose: () => void) => (
    <ListPicker title="Mention" items={people} keyOf={(p) => p.username} filter={(p, q) => (p.username + p.full_name).toLowerCase().includes(q)} onPick={onPick} onClose={onClose}
      render={(p) => <><img className="ct-row-avatar" src={p.avatar} alt="" /><span className="ct-row-text"><b>{p.full_name || p.username}</b><small>{p.username}</small></span></>} />
  ),
}

export function EmojiPicker({ onPick, onClose, title = 'Emoji reaction' }: { onPick: (e: string) => void; onClose: () => void; title?: string }) {
  return (
    <Sheet onClose={onClose} label={title}>
      <div className="ct-sheet-title">{title}</div>
      <div className="ct-emoji-grid">{EMOJIS.map((e) => <button key={e} onClick={() => onPick(e)}>{e}</button>)}</div>
    </Sheet>
  )
}

export function GifPicker({ onPick, onClose }: { onPick: (id: string) => void; onClose: () => void }) {
  const [q, setQ] = useState('')
  return (
    <Sheet onClose={onClose} tall label="GIFs">
      <div className="ct-sheet-pad"><SearchBox value={q} onChange={setQ} placeholder="Search GIFs" /></div>
      <div className="ct-gif-grid">
        {GIFS.filter((g) => !q || g.text.toLowerCase().includes(q.toLowerCase()) || g.id.includes(q.toLowerCase())).map((g) => (
          <button key={g.id} onClick={() => onPick(g.id)}>
            <StickerBody s={{ ...defaultSticker({ kind: 'gif', gif: g.id }), id: g.id }} mode="edit" />
          </button>
        ))}
      </div>
    </Sheet>
  )
}

// ----------------------------------------------------------------------------- interactive sticker editors
type Editable = Extract<StickerData, { kind: 'poll' | 'questions' | 'slider' | 'countdown' | 'add_yours' | 'hashtag' }>

export function newEditable(kind: Editable['kind'], avatar?: string): Editable {
  switch (kind) {
    case 'poll': return { kind, question: '', options: ['Yes', 'No'] }
    case 'questions': return { kind, prompt: 'Ask me a question', avatar }
    case 'slider': return { kind, question: '', emoji: '😍' }
    case 'countdown': return { kind, name: '', end: Date.now() + 24 * 3600 * 1000, reminders: true, color: '#a307ba' }
    case 'add_yours': return { kind, prompt: '', avatar }
    case 'hashtag': return { kind, tag: '' }
  }
}

const CD_COLORS = ['#a307ba', '#e1306c', '#3897f0', '#262626', '#f77737']
const toLocalInput = (ms: number) => {
  const d = new Date(ms - new Date().getTimezoneOffset() * 60000)
  return d.toISOString().slice(0, 16)
}

export function StickerEditor({ initial, onDone, onCancel }: { initial: Editable; onDone: (d: Editable) => void; onCancel: () => void }) {
  const [d, setD] = useState<Editable>(initial)
  const set = (p: Partial<Editable>) => setD((x) => ({ ...x, ...p }) as Editable)
  const key = { onKeyDown: (e: { stopPropagation: () => void }) => e.stopPropagation() }
  const ok =
    d.kind === 'poll' ? d.options.filter((o) => o.trim()).length >= 2
      : d.kind === 'hashtag' ? !!d.tag.trim()
        : true
  return (
    <div className="ct-overlay ct-sticker-editor" {...stopAll}>
      <div className="ct-topbar">
        <button onClick={onCancel}>Cancel</button>
        {d.kind === 'countdown' ? (
          <button className="ct-color-cycle" onClick={() => set({ color: next(CD_COLORS, d.color) })} aria-label="Change colour" style={{ background: d.color }} />
        ) : <span />}
        <button className="ct-done" disabled={!ok} onClick={() => onDone(d)}>Done</button>
      </div>
      <div className="ct-editor-stage">
        {d.kind === 'poll' && (
          <div className="ct-poll edit">
            <input className="ct-poll-q" autoFocus placeholder="ASK A QUESTION…" value={d.question} maxLength={60} {...key} onChange={(e) => set({ question: e.target.value })} />
            <div className="ct-poll-opts">
              {d.options.map((o, i) => (
                <div key={i} className="ct-poll-opt-edit">
                  <input value={o} maxLength={24} {...key} onChange={(e) => set({ options: d.options.map((x, j) => (j === i ? e.target.value : x)) })} />
                  {d.options.length > 2 && <button aria-label="Remove option" onClick={() => set({ options: d.options.filter((_, j) => j !== i) })}>×</button>}
                </div>
              ))}
              {d.options.length < 4 && <button className="ct-poll-add" onClick={() => set({ options: [...d.options, ''] })}>Add another option…</button>}
            </div>
          </div>
        )}
        {d.kind === 'questions' && (
          <div className="ct-questions edit">
            {d.avatar && <img className="ct-q-avatar" src={d.avatar} alt="" />}
            <input className="ct-q-prompt" autoFocus value={d.prompt} maxLength={60} {...key} onChange={(e) => set({ prompt: e.target.value })} />
            <div className="ct-q-box">Type something…</div>
            <p className="ct-editor-hint">Viewers can respond with text, a photo or a video.</p>
          </div>
        )}
        {d.kind === 'slider' && (
          <>
            <div className="ct-slider edit">
              <input className="ct-slider-q" autoFocus placeholder="Ask a question…" value={d.question} maxLength={60} {...key} onChange={(e) => set({ question: e.target.value })} />
              <div className="ct-slider-track"><span className="ct-slider-emoji" style={{ left: '8%' }}>{d.emoji}</span></div>
            </div>
            <div className="ct-emoji-row">{EMOJIS.slice(0, 8).map((e) => <button key={e} className={e === d.emoji ? 'sel' : ''} onClick={() => set({ emoji: e })}>{e}</button>)}</div>
          </>
        )}
        {d.kind === 'countdown' && (
          <div className="ct-countdown edit" style={{ background: d.color }}>
            <input className="ct-cd-name" autoFocus placeholder="COUNTDOWN NAME" value={d.name} maxLength={40} {...key} onChange={(e) => set({ name: e.target.value })} />
            <StickerBody s={{ ...defaultSticker(d), id: 'cd-preview' }} mode="edit" />
            <label className="ct-cd-when">Set end date and time
              <input type="datetime-local" value={toLocalInput(d.end)} {...key} onChange={(e) => e.target.value && set({ end: new Date(e.target.value).getTime() })} />
            </label>
          </div>
        )}
        {d.kind === 'add_yours' && (
          <div className="ct-addyours edit">
            <div className="ct-ay-head">{d.avatar && <img src={d.avatar} alt="" />}<span>Add Yours</span></div>
            <input className="ct-ay-prompt" autoFocus placeholder="Show your…" value={d.prompt} maxLength={60} {...key} onChange={(e) => set({ prompt: e.target.value })} />
            <div className="ct-ay-btn">⊕ Add yours</div>
          </div>
        )}
        {d.kind === 'hashtag' && (
          <>
            <div className="ct-chip ct-hashtag edit">#<input autoFocus value={d.tag} maxLength={30} placeholder="HASHTAG" {...key} onChange={(e) => set({ tag: e.target.value.replace(/[^\p{L}\p{N}_]/gu, '') })} /></div>
            <div className="ct-suggest">{HASHTAGS.filter((h) => h.startsWith(d.tag.toLowerCase())).slice(0, 6).map((h) => <button key={h} onClick={() => set({ tag: h })}>#{h}</button>)}</div>
          </>
        )}
      </div>
      {d.kind === 'countdown' && (
        <div className="ct-editor-footer">
          <span>Let people turn on reminders and share this countdown in their story</span>
          <Toggle on={d.reminders} onChange={(reminders) => set({ reminders })} label="Reminders" />
        </div>
      )}
    </div>
  )
}

// ----------------------------------------------------------------------------- Audio
/** Tiny WebAudio loop so picking a song is audible (all songs are made up; this is a synth, not a recording). */
export function usePreviewTone(song: Song | null, playing: boolean) {
  useEffect(() => {
    if (!song || !playing) return
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    if (!AC) return
    const ctx = new AC()
    const gain = ctx.createGain()
    gain.gain.value = 0.04
    gain.connect(ctx.destination)
    let seed = [...song.id].reduce((a, c) => a + c.charCodeAt(0), 0)
    const scale = [0, 3, 5, 7, 10, 12]
    let step = 0
    const tick = () => {
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      seed = (seed * 9301 + 49297) % 233280
      o.frequency.value = 220 * 2 ** (scale[(seed + step++) % scale.length] / 12)
      o.type = 'triangle'
      g.gain.setValueAtTime(1, ctx.currentTime)
      g.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.32)
      o.connect(g).connect(gain)
      o.start()
      o.stop(ctx.currentTime + 0.34)
    }
    const t = window.setInterval(tick, 260)
    return () => { window.clearInterval(t); ctx.close() }
  }, [song, playing])
}

export function SongArt({ art, size = 44 }: { art: string; size?: number }) {
  return <span className="ct-song-art" style={{ width: size, height: size, background: gradientCss(artColors(art), 135) }}>♪</span>
}

const AUDIO_TABS = [['foryou', 'For you'], ['trending', 'Trending'], ['original', 'Original audio'], ['saved', 'Saved']] as const

export function AudioPicker({ onChoose, onClose }: { onChoose: (s: Song) => void; onClose: () => void }) {
  const [q, setQ] = useState('')
  const [tab, setTab] = useState<(typeof AUDIO_TABS)[number][0]>('foryou')
  const [saved, setSaved] = useState<string[]>(() => SONGS.filter((s) => s.tabs.includes('saved')).map((s) => s.id))
  const [playing, setPlaying] = useState<Song | null>(null)
  const [paused, setPaused] = useState(false)
  const [feat, setFeat] = useState(0)
  usePreviewTone(playing, !paused)
  useEffect(() => {
    const t = window.setInterval(() => setFeat((f) => (f + 1) % FEATURED_SONGS.length), 3500)
    return () => window.clearInterval(t)
  }, [])
  const list = SONGS.filter((s) => (q ? (s.title + s.artist).toLowerCase().includes(q.toLowerCase()) : tab === 'saved' ? saved.includes(s.id) : s.tabs.includes(tab)))
  const featured = songById(FEATURED_SONGS[feat])!
  return (
    <Sheet onClose={onClose} tall label="Audio">
      <div className="ct-sheet-pad"><SearchBox value={q} onChange={setQ} placeholder="Search…" /></div>
      <div className="ct-tabs">
        {AUDIO_TABS.map(([id, label]) => <button key={id} className={tab === id ? 'sel' : ''} onClick={() => setTab(id)}>{label}</button>)}
      </div>
      {!q && (
        <>
          <button className="ct-featured" style={{ background: gradientCss(artColors(featured.art), 100) }} onClick={() => { setPlaying(featured); setPaused(false) }}>
            <SongArt art={featured.art} size={56} />
            <span><b>{featured.title}</b><small>{featured.artist}</small></span>
          </button>
          <div className="ct-dots small">{FEATURED_SONGS.map((id, i) => <span key={id} className={i === feat ? 'on' : ''} />)}</div>
        </>
      )}
      <div className="ct-list songs">
        {list.map((s) => (
          <div key={s.id} className={`ct-song-row ${playing?.id === s.id ? 'playing' : ''}`}>
            <button className="ct-song-main" onClick={() => { setPlaying(s); setPaused(false) }}>
              <SongArt art={s.art} />
              <span className="ct-row-text">
                <b>{playing?.id === s.id && !paused && <span className="ct-eq"><i /><i /><i /></span>}{s.title}</b>
                <small>{s.artist} · {s.reels} reels · {s.duration}</small>
              </span>
            </button>
            <button className={`ct-bookmark ${saved.includes(s.id) ? 'on' : ''}`} aria-label="Save audio"
              onClick={() => setSaved((v) => (v.includes(s.id) ? v.filter((x) => x !== s.id) : [...v, s.id]))}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill={saved.includes(s.id) ? '#fff' : 'none'} stroke="#fff" strokeWidth="2"><path d="M19 21 12 16 5 21V3h14z" /></svg>
            </button>
          </div>
        ))}
        {!list.length && <p className="ct-empty">No audio found</p>}
      </div>
      {playing && (
        <div className="ct-mini-player">
          <SongArt art={playing.art} size={36} />
          <span className="ct-row-text"><b>{playing.title}</b><small>{playing.artist}</small></span>
          <button onClick={() => setPaused(!paused)} aria-label={paused ? 'Play' : 'Pause'}>{paused ? '▶' : '❚❚'}</button>
          <button className="ct-next" onClick={() => onChoose(playing)} aria-label="Use this audio">→</button>
        </div>
      )}
    </Sheet>
  )
}

const MUSIC_STYLES: { id: MusicStyle; label: string }[] = [
  { id: 'none', label: 'None' }, { id: 'card', label: 'Card' }, { id: 'compact', label: 'Compact' }, { id: 'vinyl', label: 'Vinyl' }, { id: 'wave', label: 'Wave' },
]

export function ClipEditor({ song, initial, onDone, onCancel }: { song: Song; initial?: CreatorMusic; onDone: (m: CreatorMusic) => void; onCancel: () => void }) {
  const [style, setStyle] = useState<MusicStyle>(initial?.style ?? 'card')
  const [len, setLen] = useState<15 | 30>(initial?.clip_len ?? 15)
  const [start, setStart] = useState(initial?.clip_start ?? 0)
  const [playing, setPlaying] = useState(true)
  const [pos, setPos] = useState(0)
  usePreviewTone(song, playing)
  const total = useMemo(() => { const [m, s] = song.duration.split(':').map(Number); return m * 60 + s }, [song])
  useEffect(() => {
    if (!playing) return
    const t = window.setInterval(() => setPos((p) => (p + 0.1) % len), 100)
    return () => window.clearInterval(t)
  }, [playing, len])
  const bars = useMemo(() => Array.from({ length: 60 }, (_, i) => 0.3 + Math.abs(Math.sin(i * 1.7 + song.id.length)) * 0.7), [song])
  const wave = useRef<HTMLDivElement>(null)
  const dragWave = (e: React.PointerEvent) => {
    const r = wave.current!.getBoundingClientRect()
    const frac = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width))
    setStart(Math.round(Math.min(Math.max(0, total - len), frac * total)))
  }
  const winW = Math.min(1, len / Math.max(total, len))
  return (
    <div className="ct-overlay ct-clip" {...stopAll}>
      <div className="ct-topbar">
        <button onClick={onCancel}>Cancel</button>
        <SongArt art={song.art} size={32} />
        <button className="ct-done" onClick={() => onDone({ id: song.id, title: song.title, artist: song.artist, art: song.art, style, clip_start: start, clip_len: len })}>Done</button>
      </div>
      <div className="ct-clip-preview">
        {style !== 'none' ? <StickerBody s={{ ...defaultSticker({ kind: 'music', title: song.title, artist: song.artist, art: song.art, style }), id: 'clip' }} mode="edit" />
          : <div className="ct-clip-none">♫ {song.artist} · {song.title}<small>Shown next to your name</small></div>}
      </div>
      <div className="ct-clip-bottom">
        <div className="ct-style-row">
          {MUSIC_STYLES.map((m) => <button key={m.id} className={style === m.id ? 'sel' : ''} onClick={() => setStyle(m.id)}>{m.label}</button>)}
        </div>
        <div className="ct-clip-controls">
          <button className="ct-len" onClick={() => setLen(len === 15 ? 30 : 15)} aria-label="Clip length">{len}</button>
          <div className="ct-progress"><span style={{ width: `${(pos / len) * 100}%` }} /></div>
          <button className="ct-len" onClick={() => setPlaying(!playing)} aria-label={playing ? 'Pause' : 'Play'}>{playing ? '❚❚' : '▶'}</button>
        </div>
        <div className="ct-wave-edit" ref={wave} onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); dragWave(e) }} onPointerMove={(e) => e.buttons && dragWave(e)}>
          {bars.map((h, i) => <i key={i} style={{ height: `${h * 100}%` }} />)}
          <div className="ct-wave-window" style={{ left: `${(start / Math.max(total, len)) * 100}%`, width: `${winW * 100}%` }} />
        </div>
        <small className="ct-clip-time">{Math.floor(start / 60)}:{String(start % 60).padStart(2, '0')} · drag to choose the part of the song</small>
      </div>
    </div>
  )
}

// ----------------------------------------------------------------------------- Mention (hidden mentions)
export function MentionSheet({ people, initial, onDone }: { people: Person[]; initial: string[]; onDone: (u: string[]) => void }) {
  const [q, setQ] = useState('')
  const [sel, setSel] = useState<string[]>(initial)
  const [allowReshare, setAllowReshare] = useState(true)
  return (
    <Sheet onClose={() => onDone(sel)} tall label="Mention">
      <div className="ct-sheet-pad"><SearchBox value={q} onChange={setQ} /></div>
      <p className="ct-sheet-note">People added here will be mentioned in your story but their username won't be visible.</p>
      <div className="ct-list">
        {people.filter((p) => !q || (p.username + p.full_name).toLowerCase().includes(q.toLowerCase())).map((p) => (
          <button key={p.username} className="ct-list-row" onClick={() => setSel((s) => (s.includes(p.username) ? s.filter((x) => x !== p.username) : [...s, p.username]))}>
            <img className="ct-row-avatar" src={p.avatar} alt="" />
            <span className="ct-row-text"><b>{p.full_name || p.username}</b><small>{p.username}</small></span>
            <span className={`ct-radio ${sel.includes(p.username) ? 'on' : ''}`} />
          </button>
        ))}
      </div>
      <div className="ct-sheet-foot">
        <div className="ct-setting-row"><span>Allow people you mention to add this to their story</span><Toggle on={allowReshare} onChange={setAllowReshare} /></div>
        <button className="ct-primary" onClick={() => onDone(sel)}>Done</button>
      </div>
    </Sheet>
  )
}

// ----------------------------------------------------------------------------- Background
export function BackgroundBar({ value, allowNone, onChange, onDone, onCancel }: {
  value?: string[]; allowNone: boolean; onChange: (g?: string[]) => void; onDone: () => void; onCancel: () => void
}) {
  return (
    <div className="ct-overlay ct-bg-tool clear" {...stopAll}>
      <div className="ct-topbar"><button onClick={onCancel}>Cancel</button><b>Background</b><button className="ct-done" onClick={onDone}>Done</button></div>
      <div className="ct-bg-row">
        <button className="ct-eyedrop" aria-label="Random colours" onClick={() => onChange(GRADIENTS[Math.floor(Math.random() * GRADIENTS.length)])}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#000" strokeWidth="2"><path d="m14 7 3 3M5 19l1-4 8.5-8.5a2.1 2.1 0 0 1 3 3L9 18z" /></svg>
        </button>
        {allowNone && <button className={`ct-bg-swatch none ${!value ? 'sel' : ''}`} onClick={() => onChange(undefined)} aria-label="No background" />}
        {GRADIENTS.map((g) => (
          <button key={g.join()} className={`ct-bg-swatch ${value?.join() === g.join() ? 'sel' : ''}`} style={{ background: gradientCss(g, 135) }} onClick={() => onChange(g)} aria-label="Gradient" />
        ))}
      </div>
    </div>
  )
}

// ----------------------------------------------------------------------------- Draw
export const BRUSHES: { id: BrushTool; label: string; glyph: string }[] = [
  { id: 'pen', label: 'Pen', glyph: '✎' }, { id: 'arrow', label: 'Arrow', glyph: '↑' }, { id: 'marker', label: 'Marker', glyph: '▮' },
  { id: 'neon', label: 'Neon', glyph: '✺' }, { id: 'eraser', label: 'Eraser', glyph: '⌫' },
]

export function DrawToolbar({ tool, setTool, color, setColor, size, setSize, canUndo, onUndo, onDone }: {
  tool: BrushTool; setTool: (t: BrushTool) => void; color: string; setColor: (c: string) => void
  size: number; setSize: (n: number) => void; canUndo: boolean; onUndo: () => void; onDone: () => void
}) {
  return (
    <>
      <div className="ct-draw-top" {...stopAll}>
        <button className="ct-undo" disabled={!canUndo} onClick={onUndo} aria-label="Undo">↶</button>
        <div className="ct-brushes">
          {BRUSHES.map((b) => <button key={b.id} className={tool === b.id ? 'sel' : ''} onClick={() => setTool(b.id)} aria-label={b.label} title={b.label}>{b.glyph}</button>)}
        </div>
        <button className="ct-done" onClick={onDone}>Done</button>
      </div>
      <input className="ct-size-slider" type="range" min={0.004} max={0.05} step={0.001} value={size} aria-label="Brush size"
        onPointerDown={(e) => e.stopPropagation()} onChange={(e) => setSize(+e.target.value)} />
      {tool !== 'eraser' && <div className="ct-draw-bottom" {...stopAll}><Palette value={color} onChange={setColor} /></div>}
    </>
  )
}

// ----------------------------------------------------------------------------- More / Share / Discard
export function MoreMenu({ aiLabel, commentsOff, onToggleAi, onToggleComments, onClose }: {
  aiLabel: boolean; commentsOff: boolean; onToggleAi: () => void; onToggleComments: () => void; onClose: () => void
}) {
  return (
    <div className="ct-popover-backdrop" onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); onClose() }}>
      <div className="ct-popover" onClick={(e) => e.stopPropagation()}>
        <button onClick={onToggleAi}><span>🏷</span>Label AI{aiLabel && <em>✓</em>}</button>
        <button onClick={onToggleComments}><span>⊘</span>{commentsOff ? 'Turn on commenting' : 'Turn off commenting'}</button>
      </div>
    </div>
  )
}

export function ShareSheet({ people, avatar, closeFriendsCount, onShare, onClose }: {
  people: Person[]; avatar?: string; closeFriendsCount: number; onShare: (closeFriends: boolean, sentTo: string[]) => void; onClose: () => void
}) {
  const [aud, setAud] = useState<'story' | 'cf' | null>('story')
  const [sent, setSent] = useState<string[]>([])
  return (
    <Sheet onClose={onClose} tall label="Share">
      <div className="ct-sheet-title">Share</div>
      <div className="ct-list">
        <button className="ct-list-row" onClick={() => setAud(aud === 'story' ? null : 'story')}>
          {avatar ? <img className="ct-row-avatar" src={avatar} alt="" /> : <span className="ct-row-icon">◯</span>}
          <span className="ct-row-text"><b>Your story</b></span><span className={`ct-radio ${aud === 'story' ? 'on' : ''}`} />
        </button>
        <button className="ct-list-row" onClick={() => setAud(aud === 'cf' ? null : 'cf')}>
          <span className="ct-row-icon cf">★</span>
          <span className="ct-row-text"><b>Close Friends</b><small>{closeFriendsCount} {closeFriendsCount === 1 ? 'person' : 'people'}</small></span><span className={`ct-radio ${aud === 'cf' ? 'on' : ''}`} />
        </button>
        <div className="ct-list-head">Messages</div>
        {people.map((p) => (
          <div key={p.username} className="ct-list-row">
            <img className="ct-row-avatar" src={p.avatar} alt="" />
            <span className="ct-row-text"><b>{p.full_name || p.username}</b><small>{p.username}</small></span>
            <button className={`ct-send ${sent.includes(p.username) ? 'sent' : ''}`} onClick={() => setSent((s) => (s.includes(p.username) ? s : [...s, p.username]))}>
              {sent.includes(p.username) ? 'Sent' : 'Send'}
            </button>
          </div>
        ))}
      </div>
      <div className="ct-sheet-foot">
        <button className="ct-primary" disabled={!aud} onClick={() => aud && onShare(aud === 'cf', sent)}>Share</button>
      </div>
    </Sheet>
  )
}

export function DiscardDialog({ onDiscard, onSave, onKeep }: { onDiscard: () => void; onSave: () => void; onKeep: () => void }) {
  return (
    <div className="story-dialog-backdrop ct-dialog" onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); if (e.target === e.currentTarget) onKeep() }}>
      <div className="story-dialog">
        <div className="dialog-head"><b>Discard media?</b><span>If you go back now, you will lose any changes you've made.</span></div>
        <button className="dialog-row danger" onClick={onDiscard}>Discard</button>
        <button className="dialog-row" onClick={onSave}>Save draft</button>
        <button className="dialog-row" onClick={onKeep}>Keep editing</button>
      </div>
    </div>
  )
}

export type { CreatorSticker }
