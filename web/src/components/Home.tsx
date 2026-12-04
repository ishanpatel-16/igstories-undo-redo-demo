import { useEffect, useRef, useState } from 'react'
import { apiGet } from '../api/client'
import { compactCount, storyStore, timeAgo } from '../api/storyStore'
import type { FeedMedia, IGUser, Reel, SuggestedResponse, TimelineResponse } from '../api/types'
import { Avatar, ringFor } from './Avatar'
import {
  BookmarkIcon, CameraGlyph, ChevronLeft, ChevronRight, CommentIcon, GridIcon, HeartIcon, HomeIcon,
  MenuIcon, MoreIcon, PlusIcon, ReelsIcon, RepostIcon, SearchIcon, SendIcon, VerifiedBadge,
} from './Icons'

export function Sidebar({ me, onCreate }: { me?: IGUser; onCreate?: () => void }) {
  return (
    <nav className="sidebar">
      <div className="sidebar-logo"><CameraGlyph size={26} /></div>
      <div className="sidebar-main">
        <button className="nav-btn" aria-label="Home"><HomeIcon size={24} filled /></button>
        <button className="nav-btn" aria-label="Reels"><ReelsIcon size={24} /></button>
        <button className="nav-btn" aria-label="Messages">
          <SendIcon size={24} />
          <span className="badge">2</span>
        </button>
        <button className="nav-btn" aria-label="Search"><SearchIcon size={24} /></button>
        <button className="nav-btn" aria-label="Notifications"><HeartIcon size={24} /></button>
        <button className="nav-btn" aria-label="Create" onClick={onCreate}><PlusIcon size={24} /></button>
        <button className="nav-btn" aria-label="Profile">
          {me && <img className="nav-avatar" src={me.profile_pic_url} alt="" />}
        </button>
      </div>
      <div className="sidebar-bottom">
        <button className="nav-btn" aria-label="More"><MenuIcon size={24} /></button>
        <button className="nav-btn" aria-label="Also from Meta"><GridIcon size={24} /></button>
      </div>
    </nav>
  )
}

export function StoriesTray({
  tray,
  onOpen,
  me,
  onCreate,
}: {
  tray: Reel[]
  onOpen: (index: number) => void
  me?: IGUser
  onCreate?: () => void
}) {
  const hasOwn = !!me && tray.some((r) => r.user.pk === me.pk)
  const scroller = useRef<HTMLDivElement>(null)
  const [edges, setEdges] = useState({ left: false, right: true })

  const update = () => {
    const el = scroller.current
    if (!el) return
    setEdges({ left: el.scrollLeft > 4, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 4 })
  }
  useEffect(update, [tray.length])

  const page = (dir: number) => scroller.current?.scrollBy({ left: dir * 320, behavior: 'smooth' })

  return (
    <div className="tray-wrap">
      <div className="tray" ref={scroller} onScroll={update}>
        {me && !hasOwn && (
          <div className="tray-item">
            <button className="avatar" style={{ width: 89, height: 89, position: 'relative' }} onClick={onCreate} aria-label="Add to your story">
              <span className="avatar-inner" style={{ padding: 3 }}>
                <img src={me.hd_profile_pic_url_info.url} alt="" draggable={false} />
              </span>
              <span className="your-story-plus"><PlusIcon size={12} strokeWidth={3} /></span>
            </button>
            <span className="tray-name dim">Your story</span>
          </div>
        )}
        {tray.map((reel, i) => (
          <div className="tray-item" key={reel.id}>
            <Avatar url={reel.user.hd_profile_pic_url_info.url} size={89} ring={ringFor(reel)} onClick={() => onOpen(i)} label={`Story by ${reel.user.username}`} />
            <span className={`tray-name ${storyStore.isSeen(reel) ? 'dim' : ''}`}>
              {me && reel.user.pk === me.pk ? 'Your story' : reel.user.username}
            </span>
          </div>
        ))}
      </div>
      {edges.left && <button className="tray-chevron left" onClick={() => page(-1)} aria-label="Previous"><ChevronLeft size={14} /></button>}
      {edges.right && <button className="tray-chevron right" onClick={() => page(1)} aria-label="Next"><ChevronRight size={14} /></button>}
    </div>
  )
}

function ProgressiveImage({ media, width }: { media: FeedMedia; width: number }) {
  const cand = storyStore.pickCandidate(media.image_versions2.candidates, width)
  const [loaded, setLoaded] = useState(false)
  return (
    <div className="post-media" style={{ aspectRatio: `${media.original_width} / ${media.original_height}` }}>
      <img className="preview" src={media.preview} alt="" aria-hidden />
      <img className={`full ${loaded ? 'loaded' : ''}`} src={cand.url} onLoad={() => setLoaded(true)} alt="" />
    </div>
  )
}

export function FeedPost({ media, onAvatar, reel }: { media: FeedMedia; reel?: Reel; onAvatar?: () => void }) {
  const [liked, setLiked] = useState(false)
  return (
    <article className="post">
      <header className="post-header">
        <Avatar url={media.user.profile_pic_url} size={42 /* 32px photo inside the ring, as measured */} ring={reel ? ringFor(reel) : 'none'} onClick={reel ? onAvatar : undefined} />
        <span className="post-user">{media.user.username}</span>
        {media.user.is_verified && <VerifiedBadge />}
        <span className="dot">•</span>
        <span className="muted">{timeAgo(media.taken_at)}</span>
        <button className="icon-btn push" aria-label="More options"><MoreIcon size={24} /></button>
      </header>
      <ProgressiveImage media={media} width={468} />
      <div className="post-actions">
        <button className={`icon-btn ${liked ? 'liked' : ''}`} onClick={() => setLiked(!liked)} aria-label="Like">
          <HeartIcon size={24} filled={liked} />
        </button>
        <span className="count">{compactCount(media.like_count + (liked ? 1 : 0))}</span>
        <button className="icon-btn" aria-label="Comment"><CommentIcon size={24} /></button>
        <span className="count">{compactCount(media.comment_count)}</span>
        <button className="icon-btn" aria-label="Repost"><RepostIcon size={24} /></button>
        <span className="count">{compactCount(media.reshare_count)}</span>
        <button className="icon-btn" aria-label="Share"><SendIcon size={24} /></button>
        <button className="icon-btn push" aria-label="Save"><BookmarkIcon size={24} /></button>
      </div>
      <p className="caption"><b>{media.user.username}</b> {media.caption.text}</p>
    </article>
  )
}

export function RightRail({ me }: { me?: IGUser }) {
  const [suggested, setSuggested] = useState<SuggestedResponse['suggested_users']>([])
  useEffect(() => {
    apiGet<SuggestedResponse>('/api/v1/discover/ayml/').then(({ data }) => setSuggested(data.suggested_users))
  }, [])
  if (!me) return null
  return (
    <aside className="rail">
      <div className="rail-me">
        <img className="rail-avatar lg" src={me.profile_pic_url} alt="" />
        <div className="rail-text">
          <b>{me.username}</b>
          <span className="muted">{me.full_name}</span>
        </div>
        <button className="link">Switch</button>
      </div>
      <div className="rail-head">
        <b className="muted-strong">Suggested for you</b>
        <button className="link white">See all</button>
      </div>
      {suggested.map(({ user, social_context }) => (
        <div className="rail-row" key={user.pk}>
          <img className="rail-avatar" src={user.profile_pic_url} alt="" />
          <div className="rail-text">
            <b>{user.username}</b>
            <span className="muted small ellipsis">{social_context}</span>
          </div>
          <button className="link">Follow</button>
        </div>
      ))}
      <p className="rail-footer">
        About · Help · Press · API · Jobs · Privacy · Terms · Locations · Language
        <br />
        <br />© 2026 DEMO BUILD — NOT AFFILIATED WITH INSTAGRAM
      </p>
    </aside>
  )
}

export function useTimeline() {
  const [items, setItems] = useState<FeedMedia[]>([])
  useEffect(() => {
    apiGet<TimelineResponse>('/api/v1/feed/timeline/').then(({ data }) =>
      setItems(data.feed_items.map((f) => f.media_or_ad)),
    )
  }, [])
  return items
}

export function MessagesPill() {
  return (
    <button className="messages-pill">
      <span className="pill-icon">
        <SendIcon size={24} />
        <span className="badge">2</span>
      </span>
      <b>Messages</b>
    </button>
  )
}
