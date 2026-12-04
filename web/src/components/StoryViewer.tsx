import type React from 'react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { firstUnseenIndex, storyStore, timeAgo } from '../api/storyStore'
import { LinkStickerView, TextStickerView } from './StoryLinks'
import { CreatorLayer, mediaLayout } from '../creator/render'
import type { Reel } from '../api/types'
import {
  ChevronLeft, ChevronRight, CloseIcon, HeartIcon, MoreIcon, MusicIcon, PauseIcon, PinIcon, PlayIcon, SendIcon,
  VerifiedBadge,
} from './Icons'

interface Props {
  startIndex: number
  onClose: () => void
  viewerPk?: number // the logged-in user: their own stories get Delete in the ⋯ menu
}

function useViewport() {
  const [vp, setVp] = useState({ w: window.innerWidth, h: window.innerHeight })
  useEffect(() => {
    const on = () => setVp({ w: window.innerWidth, h: window.innerHeight })
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])
  return vp
}


export function StoryViewer({ startIndex, onClose, viewerPk }: Props) {
  const tray = useSyncExternalStore(
    (cb) => storyStore.subscribe(cb),
    () => storyStore.tray,
  )
  // Freeze the order for the session so marking seen doesn't reshuffle under the user.
  const [order] = useState(() => tray.map((r) => r.id))
  const reels = order.map((id) => tray.find((r) => r.id === id)).filter(Boolean) as Reel[]

  const [reelIndex, setReelIndex] = useState(startIndex)
  const [itemIndex, setItemIndex] = useState<number | null>(null)
  const [paused, setPaused] = useState(false)
  const [held, setHeld] = useState(false)
  const [ready, setReady] = useState(false) // current media decoded
  const [reply, setReply] = useState('')
  const [toast, setToast] = useState<string | null>(null)
  const [, force] = useState(0)
  const [menu, setMenu] = useState<'none' | 'actions' | 'confirm' | 'deleting'>('none')
  // going back into the previous person's reel lands on their LAST story (like the app)
  const enterAtEnd = useRef(false)
  // last fully-faded-in rendition: stays underneath while the next one fades in (no snap / blur flash)
  const [shownUrl, setShownUrl] = useState<string | null>(null)

  const vp = useViewport()
  const storyH = Math.min(vp.h - 24, 1000)
  const storyW = Math.round((storyH * 9) / 16)
  const sideH = Math.round(storyH * 0.4)
  const sideW = Math.round((sideH * 9) / 16)

  const reel = reels[reelIndex]
  const items = reel ? storyStore.getItems(reel.id) : undefined
  const item = items && itemIndex !== null ? items[itemIndex] : undefined
  const cand = item ? storyStore.pickCandidate(item.image_versions2.candidates, storyW) : undefined

  // hydrate + choose starting item whenever the reel changes
  useEffect(() => {
    if (!reel) return
    let cancelled = false
    setItemIndex(null)
    setShownUrl(null) // new person: start from their own preview (the card glides in meanwhile)
    storyStore.ensureReels([reel.id]).then(() => {
      if (cancelled) return
      const its = storyStore.getItems(reel.id) ?? []
      setItemIndex(enterAtEnd.current ? Math.max(0, its.length - 1) : firstUnseenIndex(reel, its))
      enterAtEnd.current = false
    })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reel?.id])

  // sliding look-ahead: only the next 3 stories are downloaded ahead of the one on screen
  useEffect(() => {
    if (itemIndex === null) return
    void storyStore.prefetchAhead(reels, reelIndex, itemIndex, storyW)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reel?.id, itemIndex])

  // keep the URL in sync like instagram.com/stories/<username>/<media_pk>/
  useEffect(() => {
    if (reel && item) window.history.replaceState({ story: true }, '', `/stories/${reel.user.username}/${item.id.split('_')[0]}/`) // ids are 64-bit: use the string form
  }, [reel, item])
  useEffect(() => {
    window.history.pushState({ story: true }, '', window.location.pathname)
    const onPop = () => onClose()
    window.addEventListener('popstate', onPop)
    return () => {
      window.removeEventListener('popstate', onPop)
      window.history.replaceState({}, '', '/')
    }
  }, [onClose])

  // wait for the rendition to decode before the timer starts (IG doesn't burn time on a spinner)
  useEffect(() => {
    if (!cand || !reel || !item) return
    let cancelled = false
    setReady(storyStore.isDecoded(cand.url))
    storyStore.decode(cand.url).then(() => {
      if (cancelled) return
      setReady(true)
      storyStore.markSeen(reel, item)
    })
    return () => {
      cancelled = true
    }
  }, [cand?.url, reel, item])

  const goNext = useCallback(() => {
    if (!items || itemIndex === null) return
    if (itemIndex < items.length - 1) setItemIndex(itemIndex + 1)
    else if (reelIndex < reels.length - 1) setReelIndex(reelIndex + 1)
    else onClose()
  }, [items, itemIndex, reelIndex, reels.length, onClose])

  const goPrev = useCallback(() => {
    if (itemIndex === null) return
    if (itemIndex > 0) setItemIndex(itemIndex - 1)
    else if (reelIndex > 0) {
      enterAtEnd.current = true
      setReelIndex(reelIndex - 1)
    }
  }, [itemIndex, reelIndex])

  // progress timer
  const progressRef = useRef(0)
  const barRef = useRef<HTMLDivElement>(null)
  const replying = reply.length > 0
  const running = ready && !paused && !held && !replying && !toast && menu === 'none'
  useLayoutEffect(() => {
    progressRef.current = 0
    if (barRef.current) barRef.current.style.transform = 'scaleX(0)'
  }, [item?.id])
  useEffect(() => {
    if (!running || !item) return
    let raf = 0
    let last = performance.now()
    const dur = item.story_duration_ms || 5000
    const tick = (now: number) => {
      progressRef.current += (now - last) / dur
      last = now
      if (barRef.current) barRef.current.style.transform = `scaleX(${Math.min(1, progressRef.current)})`
      if (progressRef.current >= 1) goNext()
      else raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [running, item, goNext])

  // keyboard
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).tagName === 'INPUT') return
      if (menu !== 'none') {
        if (e.key === 'Escape' && menu !== 'deleting') setMenu('none')
        return
      }
      if (e.key === 'ArrowRight') goNext()
      else if (e.key === 'ArrowLeft') goPrev()
      else if (e.key === 'Escape') onClose()
      else if (e.key === ' ') {
        e.preventDefault()
        setPaused((p) => !p)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [goNext, goPrev, onClose, menu])

  const sendReply = async () => {
    if (!item || !reply.trim()) return
    await storyStore.reply(item, reply.trim())
    setReply('')
    setToast('Sent')
    window.setTimeout(() => setToast(null), 1200)
  }

  const deleteCurrent = async () => {
    if (!item || !reel || viewerPk == null) return
    setMenu('deleting')
    try {
      await storyStore.deleteStory(item, viewerPk)
      const left = storyStore.getItems(reel.id) ?? []
      setMenu('none')
      if (!left.length) {
        onClose() // that was the last one
        return
      }
      // the next story slides into this index; if we deleted the last one, step back
      setItemIndex(Math.min(itemIndex ?? 0, left.length - 1))
      setShownUrl(null)
    } catch {
      setMenu('none')
      setToast("Couldn't delete story")
      window.setTimeout(() => setToast(null), 1600)
    }
  }

  const toggleLike = () => {
    if (!item) return
    void storyStore.setLiked(item, !item.has_liked)
    force((n) => n + 1)
  }

  if (!reel) return null

  const music = item?.story_music_stickers[0]?.music_asset_info
  const creator = item?.story_creator
  const creatorLayout = mediaLayout(creator ?? {})
  const location = item?.story_locations[0]
  const mention = item?.reel_mentions[0]

  // instagram.com carousel: every reel in the window is ONE persistent card element (keyed by
  // reel id) laid out at full story size and placed with translate + scale. Changing the active
  // reel only changes each card's slot, so the whole strip glides together: the outgoing story
  // shrinks into its side slot while the incoming one grows into the centre.
  const gap = 40
  const sideScale = sideH / storyH
  const slotX = (k: number) =>
    k === 0 ? 0 : Math.sign(k) * (storyW / 2 + gap + (Math.abs(k) - 1) * (sideW + gap) + sideW / 2)
  const cards = [-3, -2, -1, 0, 1, 2, 3]
    .map((k) => ({ k, idx: reelIndex + k }))
    .filter(({ idx }) => idx >= 0 && idx < reels.length)

  const sideContent = (r: Reel) => {
    const its = storyStore.getItems(r.id)
    const preview = its?.[firstUnseenIndex(r, its)]
    // never download for a side card: reuse the look-ahead image if it's local, else the inline blurred preview
    const local = preview ? storyStore.pickCandidate(preview.image_versions2.candidates, storyW).url : null
    return (
      <>
        {preview && local && storyStore.isDecoded(local) ? (
          <img className="side-bg" src={local} alt="" />
        ) : preview ? (
          <img className="side-bg blur" src={preview.preview} alt="" />
        ) : (
          <img className="side-bg blur" src={r.user.hd_profile_pic_url_info.url} alt="" />
        )}
        <div className="side-shade" />
        <div className="side-meta">
          <span className={`side-ring ${storyStore.isSeen(r) ? 'seen' : r.has_besties_media ? 'besties' : ''}`}>
            <img src={r.user.profile_pic_url} alt="" />
          </span>
          <b>{r.user.username}</b>
          <span>{timeAgo(r.latest_reel_media)}</span>
        </div>
      </>
    )
  }

  return (
    <div className="viewer" role="dialog" aria-label="Stories">
      <span className="viewer-logo">Stories demo</span>
      <button className="viewer-close" onClick={onClose} aria-label="Close"><CloseIcon size={24} /></button>

      <div className="viewer-stage" style={{ height: storyH }}>
        {cards.map(({ k, idx }) => {
          const r = reels[idx]
          const active = k === 0
          return (
            <div
              key={r.id}
              className={`story-card ${active ? 'active' : 'side'}`}
              role={active ? undefined : 'button'}
              aria-label={active ? undefined : `Open ${r.user.username}'s story`}
              onClick={active ? undefined : () => setReelIndex(idx)}
              style={
                {
                  width: storyW,
                  height: storyH,
                  left: vp.w / 2 - storyW / 2,
                  transform: `translateX(${slotX(k)}px) scale(${active ? 1 : sideScale})`,
                  opacity: Math.abs(k) >= 3 ? 0 : 1, // off-screen slot: cards slide in/out from here
                  zIndex: 10 - Math.abs(k),
                  '--inv': active ? 1 : 1 / sideScale,
                } as React.CSSProperties
              }
            >
              {active ? (
                <>
              {creatorLayout.backdrop && <div className="ct-backdrop" style={{ background: creatorLayout.backdrop }} />}
              <div className={`ct-media-wrap ${creatorLayout.mediaClass} ${creator?.boomerang ? 'ct-boomerang' : ''}`}>
              {item && !shownUrl && <img className="story-preview" src={item.preview} alt="" aria-hidden />}
              {shownUrl && shownUrl !== cand?.url && <img className="story-media ready" src={shownUrl} alt="" aria-hidden />}
              {item && cand && (
                <img
                  key={cand.url}
                  className={`story-media ${ready ? 'ready' : ''}`}
                  src={cand.url}
                  alt={`Story by ${reel.user.username}`}
                  onTransitionEnd={() => ready && setShownUrl(cand.url)}
                />
              )}
              </div>
              {!ready && !shownUrl && <div className="spinner" />}

              <div className="story-top-shade" />
              <div className="story-bottom-shade" />
              <div className="progress">
                {(items ?? Array.from({ length: reel.media_count })).map((_, i) => (
                  <div className="progress-track" key={i}>
                    {itemIndex !== null && i < itemIndex && <div className="progress-fill full" />}
                    {i === itemIndex && <div className="progress-fill" ref={barRef} />}
                  </div>
                ))}
              </div>
              <header className="story-header">
                <img className="story-avatar" src={reel.user.profile_pic_url} alt="" />
                <div className="story-titles">
                  <div className="row">
                    <b>{reel.user.username}</b>
                    {reel.user.is_verified && <VerifiedBadge size={13} />}
                    {item && <span className="time">{timeAgo(item.taken_at)}</span>}
                    {item?.audience === 'besties' && <span className="cf-badge">Close Friends</span>}
                  </div>
                  {music && (
                    <div className="row music">
                      <MusicIcon size={12} /> {music.display_artist} · {music.title}
                    </div>
                  )}
                </div>
                <button className="icon-btn" onClick={() => setPaused(!paused)} aria-label={paused ? 'Play' : 'Pause'}>
                  {paused ? <PlayIcon size={16} /> : <PauseIcon size={16} />}
                </button>
                <button
                  className="icon-btn"
                  aria-label="Menu"
                  onClick={() => (reel.user.pk === viewerPk ? setMenu('actions') : undefined)}
                >
                  <MoreIcon size={24} />
                </button>
              </header>

              {location && (
                <div className="sticker location" style={{ left: `${location.x * 100}%`, top: `${location.y * 100}%` }}>
                  <PinIcon size={14} /> {location.location.name}
                </div>
              )}
              {mention && (
                <div className="sticker mention" style={{ left: `${mention.x * 100}%`, top: `${mention.y * 100}%` }}>
                  @{mention.user.username.toUpperCase()}
                </div>
              )}

                  {/* styled stickers from the story editor replace the plain text stickers (same text) */}
                  {creator?.stickers || creator?.drawings || creator?.caption ? (
                    <div
                      className="ct-view-layer"
                      onPointerDownCapture={(e) => (e.target as HTMLElement).closest('.ct-sticker') && setHeld(true)}
                      onPointerUpCapture={() => setHeld(false)}
                      onFocusCapture={() => setPaused(true)}
                    >
                      <CreatorLayer doc={creator} />
                    </div>
                  ) : (
                    (item?.story_text_stickers ?? []).map((t, i) => <TextStickerView key={`t${i}`} s={t} />)
                  )}
                  {(item?.related_links ?? []).filter((l) => l.visible && l.box).map((l) => (
                    <LinkStickerView key={l.id} text={l.label || l.display_url} box={l.box!} href={l.shim_url} />
                  ))}

          {/* tap zones: left third = back, rest = forward, hold = pause */}
              <div
                className="tap-zone left"
                onClick={goPrev}
                onPointerDown={() => setHeld(true)}
                onPointerUp={() => setHeld(false)}
                onPointerLeave={() => setHeld(false)}
              />
              <div
                className="tap-zone right"
                onClick={goNext}
                onPointerDown={() => setHeld(true)}
                onPointerUp={() => setHeld(false)}
                onPointerLeave={() => setHeld(false)}
              />


              <footer className="story-footer">
                <input
                  className="reply"
                  placeholder={`Reply to ${reel.user.username}...`}
                  value={reply}
                  onChange={(e) => setReply(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && sendReply()}
                />
                {replying ? (
                  <button className="send-text" onClick={sendReply}>Send</button>
                ) : (
                  <>
                    <button className={`icon-btn ${item?.has_liked ? 'liked' : ''}`} onClick={toggleLike} aria-label="Like">
                      <HeartIcon size={26} filled={item?.has_liked} />
                    </button>
                    <button className="icon-btn" aria-label="Share"><SendIcon size={26} /></button>
                  </>
                )}
              </footer>
              {toast && <div className="toast">{toast}</div>}
              {menu !== 'none' && (
                <div className="story-dialog-backdrop" onClick={() => menu !== 'deleting' && setMenu('none')}>
                  <div className="story-dialog" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
                    {menu === 'actions' ? (
                      <>
                        <button className="dialog-row danger" onClick={() => setMenu('confirm')}>Delete</button>
                        <button className="dialog-row" onClick={() => setMenu('none')}>Cancel</button>
                      </>
                    ) : (
                      <>
                        <div className="dialog-head">
                          <b>Delete story?</b>
                          <span>This story will be permanently deleted.</span>
                        </div>
                        <button className="dialog-row danger" disabled={menu === 'deleting'} onClick={deleteCurrent}>
                          {menu === 'deleting' ? 'Deleting…' : 'Delete'}
                        </button>
                        <button className="dialog-row" disabled={menu === 'deleting'} onClick={() => setMenu('none')}>
                          Cancel
                        </button>
                      </>
                    )}
                  </div>
                </div>
              )}
                </>
              ) : (
                sideContent(r)
              )}
            </div>
          )
        })}

        {reelIndex > 0 && (
          <button className="viewer-nav prev" style={{ left: vp.w / 2 - storyW / 2 - 36 }} onClick={goPrev} aria-label="Previous">
            <ChevronLeft size={16} />
          </button>
        )}
        <button className="viewer-nav next" style={{ left: vp.w / 2 + storyW / 2 + 12 }} onClick={goNext} aria-label="Next">
          <ChevronRight size={16} />
        </button>
      </div>
    </div>
  )
}
