// Client-side story delivery, modelled on how the IG clients behave:
//  - the tray arrives with the first few reels already hydrated
//  - other reels are batch-hydrated through reels_media ahead of the viewer
//  - media renditions are picked per display size and decoded before showing
//  - seen receipts are queued and flushed in batches
import { apiGet, apiPost, apiUpload, getCachedSnapshot } from './client'
import type { ImageCandidate, Reel, ReelsMediaResponse, ReelsTrayResponse, StoryItem } from './types'

const TRAY_PATH = '/api/v1/feed/reels_tray/'
const HYDRATE_BATCH = 5
const SEEN_FLUSH_MS = 1500
/** How many upcoming stories the client downloads ahead of the one on screen. */
export const LOOKAHEAD = 3

/** Where the viewer lands when entering a reel: first item newer than the seen mark. */
export function firstUnseenIndex(reel: Reel, items: StoryItem[]) {
  const i = items.findIndex((it) => it.taken_at > reel.seen && !it.viewer_has_seen)
  return i === -1 ? 0 : i
}

type Listener = () => void

class StoryStore {
  tray: Reel[] = []
  lastTrayCache: string | null = null
  private items = new Map<number, StoryItem[]>() // reel id -> hydrated items
  private inflight = new Map<number, Promise<void>>()
  private decoded = new Set<string>()
  private seenQueue: Record<string, string[]> = {}
  private seenTimer: number | undefined
  private listeners = new Set<Listener>()

  subscribe(fn: Listener) {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }

  private emit() {
    this.tray = [...this.tray]
    this.listeners.forEach((l) => l())
  }

  /** Paint from the persisted snapshot first, then revalidate with the server. */
  async loadTray() {
    const snapshot = getCachedSnapshot<ReelsTrayResponse>(TRAY_PATH)
    if (snapshot && this.tray.length === 0) this.ingestTray(snapshot, 'snapshot')
    const { data, meta } = await apiGet<ReelsTrayResponse>(TRAY_PATH, { persist: true })
    this.ingestTray(data, meta.fromRevalidation ? '304' : meta.cache ?? 'network')
  }

  private ingestTray(data: ReelsTrayResponse, source: string) {
    for (const reel of data.tray) {
      if (reel.items?.length) this.items.set(reel.id, reel.items)
    }
    // keep optimistic seen marks that the server may not have caught up with
    const localSeen = new Map(this.tray.map((r) => [r.id, r.seen]))
    this.tray = data.tray.map((r) => ({ ...r, seen: Math.max(r.seen, localSeen.get(r.id) ?? 0) }))
    this.lastTrayCache = source
    this.emit()
  }

  getItems(reelId: number): StoryItem[] | undefined {
    return this.items.get(reelId)
  }

  isSeen(reel: Reel) {
    return reel.seen >= reel.latest_reel_media
  }

  /** Hydrate reels (batched through reels_media) that we don't have items for yet. */
  async ensureReels(ids: number[]) {
    const missing = ids.filter((id) => !this.items.has(id) && !this.inflight.has(id))
    const waits = ids.map((id) => this.inflight.get(id)).filter(Boolean) as Promise<void>[]
    for (let i = 0; i < missing.length; i += HYDRATE_BATCH) {
      const batch = missing.slice(i, i + HYDRATE_BATCH)
      const qs = batch.map((id) => `reel_ids=${id}`).join('&')
      const p = apiGet<ReelsMediaResponse>(`/api/v1/feed/reels_media/?${qs}`).then(({ data }) => {
        for (const [id, reel] of Object.entries(data.reels)) {
          if (reel.items) this.items.set(Number(id), reel.items)
        }
        batch.forEach((id) => this.inflight.delete(id))
      })
      batch.forEach((id) => this.inflight.set(id, p))
      waits.push(p)
    }
    await Promise.all(waits)
  }

  /** Pick the smallest rendition that still covers the display size at device DPR. */
  pickCandidate(cands: ImageCandidate[], displayWidth: number): ImageCandidate {
    const need = displayWidth * (window.devicePixelRatio || 1)
    const sorted = [...cands].sort((a, b) => a.width - b.width)
    return sorted.find((c) => c.width >= need) ?? sorted[sorted.length - 1]
  }

  async decode(url: string) {
    if (this.decoded.has(url)) return
    const img = new Image()
    img.decoding = 'async'
    img.src = url
    try {
      await img.decode()
      this.decoded.add(url)
    } catch {
      /* ignore: <img> will retry */
    }
  }

  isDecoded(url: string) {
    return this.decoded.has(url)
  }

  /**
   * Sliding look-ahead: download only the next LOOKAHEAD stories in viewing order
   * (rest of the current reel, then where the viewer will land in the following reels).
   * Reels are hydrated (JSON) only when the look-ahead actually reaches them.
   */
  async prefetchAhead(reels: Reel[], reelIndex: number, itemIndex: number, displayWidth: number) {
    const upcoming: StoryItem[] = []
    for (let r = reelIndex; r < reels.length && upcoming.length < LOOKAHEAD; r++) {
      const reel = reels[r]
      await this.ensureReels([reel.id])
      const items = this.items.get(reel.id) ?? []
      const start = r === reelIndex ? itemIndex + 1 : firstUnseenIndex(reel, items)
      upcoming.push(...items.slice(start, start + LOOKAHEAD - upcoming.length))
    }
    await Promise.all(upcoming.map((it) => this.decode(this.pickCandidate(it.image_versions2.candidates, displayWidth).url)))
    this.emit() // let neighbours swap their blurred preview for the now-local image
  }

  markSeen(reel: Reel, item: StoryItem) {
    const key = `${item.id}_${reel.id}`
    this.seenQueue[key] = [`${item.taken_at}_${Math.floor(Date.now() / 1000)}`]
    item.viewer_has_seen = true
    if (item.taken_at > reel.seen) {
      this.tray = this.tray.map((r) => (r.id === reel.id ? { ...r, seen: Math.max(r.seen, item.taken_at) } : r))
      this.emit()
    }
    window.clearTimeout(this.seenTimer)
    this.seenTimer = window.setTimeout(() => this.flushSeen(), SEEN_FLUSH_MS)
  }

  flushSeen(keepalive = false) {
    const reels = this.seenQueue
    if (!Object.keys(reels).length) return
    this.seenQueue = {}
    void apiPost('/api/v1/media/seen/', { reels }, { keepalive })
  }

  async setLiked(item: StoryItem, liked: boolean) {
    item.has_liked = liked
    this.emit()
    await apiPost(`/api/v1/story_interactions/${liked ? 'send' : 'unsend'}_story_like/`, { media_id: item.id })
  }

  async reply(item: StoryItem, text: string) {
    return apiPost('/api/v1/direct_v2/threads/broadcast/reel_share/', { media_id: item.id, text })
  }

  /** Upload bytes only (rupload). */
  async uploadBytes(file: Blob) {
    const uploadId = `${Date.now()}${Math.floor(Math.random() * 1e6)}`
    await apiUpload(`/api/v1/rupload_igphoto/${uploadId}/`, file)
    return uploadId
  }

  /** Upload -> configure_to_story -> refresh own reel. */
  async uploadStory(
    file: Blob,
    ownerId: number,
    onStage?: (s: 'uploading' | 'processing' | 'done') => void,
    extra: Record<string, unknown> = {},
  ) {
    onStage?.('uploading')
    const uploadId = await this.uploadBytes(file)
    return this.publishStory({ upload_id: uploadId, ...extra }, ownerId, onStage)
  }

  /** configure_to_story -> refresh own reel. Also used directly for Create-mode and Layout stories (the server renders those). */
  async publishStory(body: Record<string, unknown>, ownerId: number, onStage?: (s: 'uploading' | 'processing' | 'done') => void) {
    const { media } = await apiPost<{ media: StoryItem }>('/api/v1/media/configure_to_story/', body)
    onStage?.('processing')
    await this.loadTray()
    await this.refreshReel(ownerId)
    onStage?.('done')
    return media
  }

  /** Re-fetch one reel even if hydrated (ETag makes unchanged reels a cheap 304). */
  async refreshReel(reelId: number) {
    const { data } = await apiGet<ReelsMediaResponse>(`/api/v1/feed/reels_media/?reel_ids=${reelId}`)
    const reel = data.reels[String(reelId)]
    if (reel?.items) this.items.set(reelId, reel.items)
    else this.items.delete(reelId)
    this.emit()
  }

  async deleteStory(item: StoryItem, ownerId: number) {
    await apiPost(`/api/v1/media/${item.id}/delete/`, {})
    await this.loadTray()
    await this.refreshReel(ownerId)
  }

  /** Tray order after the viewer finishes watching: unseen first (stable), seen last. */
  reorderAfterViewing() {
    const unseen = this.tray.filter((r) => !this.isSeen(r))
    const seen = this.tray.filter((r) => this.isSeen(r))
    this.tray = [...unseen, ...seen]
    this.emit()
  }
}

export const storyStore = new StoryStore()

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => storyStore.flushSeen(true))
}

export function timeAgo(ts: number) {
  const s = Math.max(1, Math.floor(Date.now() / 1000) - ts)
  if (s < 60) return `${s}s`
  if (s < 3600) return `${Math.floor(s / 60)}m`
  if (s < 86400) return `${Math.floor(s / 3600)}h`
  return `${Math.floor(s / 86400)}d`
}

export function compactCount(n: number) {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, '')}K`
  return String(n)
}
