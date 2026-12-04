// Renders a story's creator layer (drawings + stickers). Shared by the editor (editable) and the viewer
// (interactive: vote in polls, drag sliders, answer questions …). Sizes use cqw so the composer card and
// the viewer card render identically at any size.
import { useEffect, useState, type CSSProperties, type PointerEvent as RPointerEvent, type ReactNode } from 'react'
import {
  artColors, countdownLabel, countdownUnits, GIFS, seededVotes,
  type CreatorDoc, type CreatorSticker, type Stroke, type StickerData,
} from './creatorData'

/** Live preview of the camera effects (the server bakes the same treatment into the posted image). */
export const EFFECT_CSS: Record<string, string> = {
  golden: 'sepia(.25) saturate(1.3) brightness(1.05)',
  noir: 'grayscale(1) contrast(1.25)',
  film: 'contrast(.9) sepia(.18) saturate(.9)',
  dreamy: 'brightness(1.1) saturate(1.15) contrast(.92)',
  vivid: 'saturate(1.6) contrast(1.15)',
  cool: 'hue-rotate(-14deg) saturate(1.1) brightness(1.02)',
  retro: 'sepia(.45) saturate(.8)',
  fade: 'contrast(.75) brightness(1.08)',
  neon: 'contrast(1.3) hue-rotate(20deg) saturate(1.4)',
}

export const gradientCss =(cols: string[], angle = 160) => `linear-gradient(${angle}deg, ${cols.join(', ')})`

const VB_W = 900
const VB_H = 1600

/** One stroke as SVG (viewBox 900x1600 = the 9:16 story). */
export function StrokePath({ s }: { s: Stroke }) {
  const pts = s.points.map(([x, y]) => [x * VB_W, y * VB_H])
  const w = s.size * VB_W
  const d = pts.length === 1 ? `M${pts[0][0]},${pts[0][1]} l0.1,0` : 'M' + pts.map((p) => p.join(',')).join(' L')
  const common = { d, fill: 'none', strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }
  if (s.tool === 'marker') return <path {...common} stroke={s.color} strokeWidth={w * 1.6} strokeOpacity={0.55} strokeLinecap="square" />
  if (s.tool === 'neon')
    return (
      <g>
        <path {...common} stroke={s.color} strokeWidth={w * 2.6} strokeOpacity={0.45} style={{ filter: `blur(${w * 0.7}px)` }} />
        <path {...common} stroke="#fff" strokeWidth={w * 0.7} />
      </g>
    )
  if (s.tool === 'arrow' && pts.length > 1) {
    const [x1, y1] = pts[pts.length - 1]
    const [x0, y0] = pts[Math.max(0, pts.length - 6)]
    const a = Math.atan2(y1 - y0, x1 - x0)
    const L = Math.max(28, w * 4)
    const head = `M${x1 - L * Math.cos(a - 0.5)},${y1 - L * Math.sin(a - 0.5)} L${x1},${y1} L${x1 - L * Math.cos(a + 0.5)},${y1 - L * Math.sin(a + 0.5)}`
    return (
      <g>
        <path {...common} stroke={s.color} strokeWidth={w} />
        <path d={head} fill="none" stroke={s.color} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" />
      </g>
    )
  }
  return <path {...common} stroke={s.color} strokeWidth={w} />
}

export function DrawingLayer({ strokes, live }: { strokes: Stroke[]; live?: Stroke | null }) {
  if (!strokes.length && !live) return null
  return (
    <svg className="ct-drawing" viewBox={`0 0 ${VB_W} ${VB_H}`} preserveAspectRatio="none" aria-hidden>
      {strokes.map((s, i) => <StrokePath key={i} s={s} />)}
      {live && <StrokePath s={live} />}
    </svg>
  )
}

// ----------------------------------------------------------------------------- text styles
export function textStyle(s: Extract<StickerData, { kind: 'text' }>): CSSProperties {
  const light = ['#ffffff', '#fdcb5c', '#ffd2d3', '#ffdbb4', '#efefef', '#dbdbdb', '#c7c7c7'].includes(s.color.toLowerCase())
  const st: CSSProperties = { fontSize: `${s.size}cqw`, textAlign: s.align, color: s.color }
  if (s.bg === 'solid') {
    st.background = s.color
    st.color = light ? '#000' : '#fff'
  } else if (s.bg === 'soft') {
    st.background = 'rgba(0,0,0,.45)'
  }
  if (s.effect === 'outline') st.WebkitTextStroke = `0.25cqw ${light ? '#000' : '#fff'}`
  if (s.effect === 'glow') st.textShadow = `0 0 1.5cqw ${s.color}, 0 0 4cqw ${s.color}`
  if (s.effect === 'shadow') st.textShadow = '0.6cqw 0.6cqw 0 rgba(0,0,0,.55)'
  if (s.font === 'neon' && s.effect === 'none') st.textShadow = `0 0 1.2cqw ${s.color}, 0 0 3cqw ${s.color}`
  return st
}

// ----------------------------------------------------------------------------- stickers
type Mode = 'edit' | 'view'

function useNow(active: boolean) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!active) return
    const t = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(t)
  }, [active])
  return now
}

const stop = (e: { stopPropagation: () => void }) => e.stopPropagation()

function Poll({ s, mode }: { s: Extract<CreatorSticker, { kind: 'poll' }>; mode: Mode }) {
  const [vote, setVote] = useState<number | null>(null)
  const base = seededVotes(s.id, s.options.length)
  const counts = base.map((c, i) => c + (vote === i ? 1 : 0))
  const total = counts.reduce((a, b) => a + b, 0)
  return (
    <div className="ct-poll">
      {s.question && <div className="ct-poll-q">{s.question}</div>}
      <div className="ct-poll-opts">
        {s.options.map((o, i) => (
          <button
            key={i}
            className={`ct-poll-opt ${vote === i ? 'mine' : ''}`}
            disabled={mode === 'edit' || vote !== null}
            onPointerDown={mode === 'view' ? stop : undefined}
            onClick={(e) => { e.stopPropagation(); setVote(i) }}
          >
            {vote !== null && <span className="ct-poll-bar" style={{ width: `${(counts[i] / total) * 100}%` }} />}
            <span className="ct-poll-label">{o}</span>
            {vote !== null && <span className="ct-poll-pct">{Math.round((counts[i] / total) * 100)}%</span>}
          </button>
        ))}
      </div>
    </div>
  )
}

function Slider({ s, mode }: { s: Extract<CreatorSticker, { kind: 'slider' }>; mode: Mode }) {
  const [val, setVal] = useState<number | null>(null)
  const avg = (seededVotes(s.id, 1)[0] * 5) % 100
  const set = (e: RPointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    setVal(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)))
  }
  return (
    <div className="ct-slider">
      {s.question && <div className="ct-slider-q">{s.question}</div>}
      <div
        className="ct-slider-track"
        onPointerDown={mode === 'view' ? (e) => { e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); set(e) } : undefined}
        onPointerMove={mode === 'view' ? (e) => e.buttons && set(e) : undefined}
      >
        <div className="ct-slider-fill" style={{ width: `${(val ?? 0) * 100}%` }} />
        <span className="ct-slider-emoji" style={{ left: `${(val ?? 0.08) * 100}%` }}>{s.emoji}</span>
        {val !== null && <span className="ct-slider-avg" style={{ left: `${avg}%` }} title="Average" />}
      </div>
    </div>
  )
}

function Questions({ s, mode }: { s: Extract<CreatorSticker, { kind: 'questions' }>; mode: Mode }) {
  const [draft, setDraft] = useState('')
  const [sent, setSent] = useState(false)
  return (
    <div className="ct-questions">
      {s.avatar && <img className="ct-q-avatar" src={s.avatar} alt="" />}
      <div className="ct-q-prompt">{s.prompt || 'Ask me a question'}</div>
      {mode === 'view' && !sent ? (
        <form className="ct-q-box" onSubmit={(e) => { e.preventDefault(); if (draft.trim()) setSent(true) }} onPointerDown={stop} onClick={stop}>
          <input value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={stop} placeholder="Type something…" maxLength={120} />
        </form>
      ) : (
        <div className="ct-q-box">{sent ? 'Sent ✓' : mode === 'edit' ? 'Viewers respond here' : 'Type something…'}</div>
      )}
    </div>
  )
}

function Countdown({ s, mode }: { s: Extract<CreatorSticker, { kind: 'countdown' }>; mode: Mode }) {
  const now = useNow(true)
  const [remind, setRemind] = useState(false)
  const digits = countdownLabel(s.end, now)
  const units = countdownUnits(s.end, now)
  return (
    <div className="ct-countdown" style={{ background: s.color }}>
      <div className="ct-cd-name">{s.name || 'COUNTDOWN'}</div>
      <div className="ct-cd-digits">
        {digits.map((d, i) => (
          <div key={i} className="ct-cd-cell">
            <b>{d}</b>
            <span>{units[i]}</span>
          </div>
        ))}
      </div>
      {s.reminders && mode === 'view' && (
        <button className={`ct-cd-remind ${remind ? 'on' : ''}`} onPointerDown={stop} onClick={(e) => { e.stopPropagation(); setRemind(!remind) }}>
          {remind ? '🔔 Reminder set' : '🔔 Remind me'}
        </button>
      )}
    </div>
  )
}

function EmojiReaction({ s, mode }: { s: Extract<CreatorSticker, { kind: 'emoji' }>; mode: Mode }) {
  const [bursts, setBursts] = useState<number[]>([])
  return (
    <button
      className="ct-emoji"
      onPointerDown={mode === 'view' ? stop : undefined}
      onClick={mode === 'view' ? (e) => { e.stopPropagation(); setBursts((b) => [...b, Date.now()]) } : undefined}
    >
      {s.emoji}
      {bursts.map((b) => <span key={b} className="ct-emoji-burst">{s.emoji}</span>)}
    </button>
  )
}

function ViewButton({ mode, children, done, className }: { mode: Mode; children: ReactNode; done: ReactNode; className: string }) {
  const [on, setOn] = useState(false)
  return (
    <button className={className} disabled={mode === 'edit'} onPointerDown={mode === 'view' ? stop : undefined} onClick={(e) => { e.stopPropagation(); setOn(true) }}>
      {on ? done : children}
    </button>
  )
}

export function StickerBody({ s, mode, meAvatar }: { s: CreatorSticker; mode: Mode; meAvatar?: string }) {
  switch (s.kind) {
    case 'text':
      return (
        <div className={`ct-text font-${s.font} ${s.animate ? 'animate' : ''} ${s.bg !== 'none' ? 'has-bg' : ''}`} style={textStyle(s)}>
          {s.text}
        </div>
      )
    case 'poll':
      return <Poll s={s} mode={mode} />
    case 'questions':
      return <Questions s={s} mode={mode} />
    case 'slider':
      return <Slider s={s} mode={mode} />
    case 'countdown':
      return <Countdown s={s} mode={mode} />
    case 'add_yours':
      return (
        <div className="ct-addyours">
          <div className="ct-ay-head">{(s.avatar || meAvatar) && <img src={s.avatar || meAvatar} alt="" />}<span>Add Yours</span></div>
          <div className="ct-ay-prompt">{s.prompt || 'Show your…'}</div>
          <ViewButton mode={mode} className="ct-ay-btn" done="Added ✓">⊕ Add yours</ViewButton>
        </div>
      )
    case 'location':
      return <div className="ct-chip ct-location">📍 {s.name.toUpperCase()}</div>
    case 'mention':
      return <div className="ct-chip ct-mention">@{s.username.toUpperCase()}</div>
    case 'hashtag':
      return <div className="ct-chip ct-hashtag">#{s.tag.toUpperCase()}</div>
    case 'emoji':
      return <EmojiReaction s={s} mode={mode} />
    case 'gif': {
      const g = GIFS.find((x) => x.id === s.gif) ?? GIFS[0]
      return (
        <div className={`ct-gif anim-${g.anim}`}>
          <span className="ct-gif-emoji">{g.emoji}</span>
          <span className="ct-gif-text">{g.text}</span>
        </div>
      )
    }
    case 'music': {
      const [c1, c2] = artColors(s.art)
      const art = <span className="ct-music-art" style={{ background: gradientCss([c1, c2], 135) }} />
      if (s.style === 'compact')
        return <div className="ct-music compact">{art}<span><b>{s.title}</b> · {s.artist}</span></div>
      if (s.style === 'vinyl')
        return <div className="ct-music vinyl"><span className="ct-vinyl" style={{ background: `radial-gradient(circle, #111 18%, ${c1} 19%, ${c2} 46%, #111 47%)` }} /><b>{s.title}</b><span>{s.artist}</span></div>
      if (s.style === 'wave')
        return (
          <div className="ct-music wave">
            <div className="ct-wave">{Array.from({ length: 14 }, (_, i) => <i key={i} style={{ animationDelay: `${i * 0.07}s` }} />)}</div>
            <b>{s.title}</b><span>{s.artist}</span>
          </div>
        )
      return <div className="ct-music card">{art}<div><b>{s.title}</b><span>{s.artist}</span></div></div>
    }
    case 'photo':
      return <img className="ct-photo" src={s.src} alt="" draggable={false} />
    case 'cutout':
      return <img className="ct-cutout" src={s.src} alt="" draggable={false} />
    case 'frame':
      return (
        <div className="ct-frame">
          <img src={s.src} alt="" draggable={false} />
          <span>{s.caption || new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span>
        </div>
      )
    case 'photostrip':
      return (
        <div className="ct-strip">
          {['none', 'grayscale(1)', 'sepia(.6) saturate(1.3)'].map((f, i) => <img key={i} src={s.src} alt="" style={{ filter: f }} draggable={false} />)}
        </div>
      )
    case 'avatar':
      return <div className="ct-avatar"><img src={s.url} alt="" draggable={false} /><span>👋</span></div>
    case 'highlight': {
      return (
        <div className="ct-highlight">
          <span className="ct-hl-cover" style={{ background: gradientCss(artColors(s.cover), 135) }} />
          <div><small>HIGHLIGHT</small><b>{s.name}</b></div>
        </div>
      )
    }
    case 'donation':
      return (
        <div className="ct-donation">
          <div className="ct-don-org">♡ {s.org}</div>
          <ViewButton mode={mode} className="ct-don-btn" done="Thanks for supporting! (demo)">Donate</ViewButton>
        </div>
      )
    case 'time': {
      const d = new Date(s.ts)
      return s.style === 'date'
        ? <div className="ct-time date"><small>{d.toLocaleDateString(undefined, { weekday: 'long' })}</small><b>{d.toLocaleDateString(undefined, { month: 'long', day: 'numeric' })}</b></div>
        : <div className="ct-time">{d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</div>
    }
  }
}

export const stickerTransform = (s: CreatorSticker) => `translate(-50%, -50%) rotate(${s.rot}deg) scale(${s.scale})`

/** Read-only/interactive layer for the viewer. */
export function CreatorLayer({ doc, meAvatar }: { doc: CreatorDoc; meAvatar?: string }) {
  return (
    <>
      <DrawingLayer strokes={doc.drawings ?? []} />
      {(doc.stickers ?? []).map((s) => (
        <div key={s.id} className={`ct-sticker view kind-${s.kind}`} style={{ left: `${s.x * 100}%`, top: `${s.y * 100}%`, transform: stickerTransform(s) }}>
          <StickerBody s={s} mode="view" meAvatar={meAvatar} />
        </div>
      ))}
      {doc.caption && <div className="ct-caption-view">{doc.caption}</div>}
      {doc.ai_label && <div className="ct-ai-label">AI info</div>}
    </>
  )
}

/** Background gradient + how the media sits on it (Create mode / Background tool). */
export function mediaLayout(doc: CreatorDoc): { backdrop?: string; mediaClass: string } {
  if (!doc.background || doc.create_mode) return { mediaClass: '' }
  return { backdrop: gradientCss(doc.background), mediaClass: 'ct-inset' }
}
