// Story delivery on mobile:
//  - cold start paints from the tray persisted by the native module (sync read),
//    then revalidates with If-None-Match
//  - reels beyond the pre-hydrated ones are batch-fetched through reels_media
//  - renditions are prefetched natively into the disk cache <Image> reads from
//  - seen receipts are batched
import { Dimensions, PixelRatio } from 'react-native';
import NativeIGMediaCache from '../../specs/NativeIGMediaCache';
import { apiGet, apiPost, apiPostJson, apiUpload, seedEtag } from './client';
import type { ImageCandidate, Reel, ReelsMediaResponse, ReelsTrayResponse, StoryItem } from './types';
import { logError } from '../logError';

const TRAY_PATH = '/api/v1/feed/reels_tray/';
const HYDRATE_BATCH = 5;
const SEEN_FLUSH_MS = 1500;
/** How many upcoming stories the client downloads ahead of the one on screen. */
export const LOOKAHEAD = 3;

/** Where the viewer lands when entering a reel: first item newer than the seen mark. */
export function firstUnseenIndex(reel: Reel, items: StoryItem[]) {
  const i = items.findIndex(it => it.taken_at > reel.seen && !it.viewer_has_seen);
  return i === -1 ? 0 : i;
}

type Listener = () => void;

class StoryStore {
  tray: Reel[] = [];
  trayOrigin = 'empty'; // where the current tray came from (persisted / 304 / L1 / MISS...)
  private items = new Map<number, StoryItem[]>();
  private inflight = new Map<number, Promise<void>>();
  private seenQueue: Record<string, string[]> = {};
  private seenTimer: ReturnType<typeof setTimeout> | undefined;
  private listeners = new Set<Listener>();

  subscribe = (fn: Listener) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };

  getTray = () => this.tray;

  private emit() {
    this.tray = [...this.tray];
    this.listeners.forEach(l => l());
  }

  hydrateFromDisk() {
    try {
      const raw = NativeIGMediaCache.readPersistedTray();
      if (!raw) {
        return;
      }
      const { etag, body } = JSON.parse(raw) as { etag: string; body: ReelsTrayResponse };
      seedEtag(TRAY_PATH, etag, body);
      this.ingest(body, 'disk');
    } catch {
      /* corrupt file: ignore, network will replace it */
    }
  }

  async loadTray() {
    const { data, meta, etag } = await apiGet<ReelsTrayResponse>(TRAY_PATH);
    this.ingest(data, meta.revalidated ? '304' : meta.cache ?? 'network');
    if (etag && !meta.revalidated) {
      NativeIGMediaCache.persistTray(JSON.stringify({ etag, body: data }));
    }
  }

  private ingest(data: ReelsTrayResponse, origin: string) {
    for (const reel of data.tray) {
      if (reel.items?.length) {
        this.items.set(reel.id, reel.items);
      }
    }
    const localSeen = new Map(this.tray.map(r => [r.id, r.seen]));
    this.tray = data.tray.map(r => ({ ...r, seen: Math.max(r.seen, localSeen.get(r.id) ?? 0) }));
    this.trayOrigin = origin;
    this.emit();
  }

  getItems(reelId: number) {
    return this.items.get(reelId);
  }

  isSeen(reel: Reel) {
    return reel.seen >= reel.latest_reel_media;
  }

  async ensureReels(ids: number[]) {
    const missing = ids.filter(id => !this.items.has(id) && !this.inflight.has(id));
    const waits = ids.map(id => this.inflight.get(id)).filter(Boolean) as Promise<void>[];
    for (let i = 0; i < missing.length; i += HYDRATE_BATCH) {
      const batch = missing.slice(i, i + HYDRATE_BATCH);
      const qs = batch.map(id => `reel_ids=${id}`).join('&');
      const p = apiGet<ReelsMediaResponse>(`/api/v1/feed/reels_media/?${qs}`)
        .then(({ data }) => {
          for (const [id, reel] of Object.entries(data.reels)) {
            if (reel.items) {
              this.items.set(Number(id), reel.items);
            }
          }
        })
        .finally(() => batch.forEach(id => this.inflight.delete(id)));
      batch.forEach(id => this.inflight.set(id, p));
      waits.push(p);
    }
    await Promise.all(waits);
  }

  /** Smallest rendition that covers the screen width in physical pixels. */
  pickCandidate(cands: ImageCandidate[], widthDp = Dimensions.get('window').width): ImageCandidate {
    const need = PixelRatio.getPixelSizeForLayoutSize(widthDp);
    const sorted = [...cands].sort((a, b) => a.width - b.width);
    return sorted.find(c => c.width >= need) ?? sorted[sorted.length - 1];
  }

  isCached(url: string) {
    return NativeIGMediaCache.isCached(url);
  }

  /** URLs the look-ahead has put in the native disk cache (safe to render off-screen). */
  private local = new Set<string>();

  isLocal(url: string) {
    return this.local.has(url);
  }

  /**
   * Sliding look-ahead: download only the next LOOKAHEAD stories in viewing order
   * (rest of the current reel, then where the viewer lands in the following reels).
   * Reels are hydrated (JSON) only when the look-ahead actually reaches them.
   */
  async prefetchAhead(reels: Reel[], reelIndex: number, itemIndex: number) {
    const upcoming: StoryItem[] = [];
    for (let r = reelIndex; r < reels.length && upcoming.length < LOOKAHEAD; r++) {
      const reel = reels[r];
      await this.ensureReels([reel.id]);
      const its = this.items.get(reel.id) ?? [];
      const start = r === reelIndex ? itemIndex + 1 : firstUnseenIndex(reel, its);
      upcoming.push(...its.slice(start, start + LOOKAHEAD - upcoming.length));
    }
    const urls = upcoming.map(it => this.pickCandidate(it.image_versions2.candidates).url);
    if (!urls.length) {
      return;
    }
    await NativeIGMediaCache.prefetch(urls).catch(() => 0);
    let changed = false;
    for (const u of urls) {
      if (!this.local.has(u) && NativeIGMediaCache.isCached(u)) {
        this.local.add(u);
        changed = true;
      }
    }
    if (changed) {
      this.emit(); // neighbours can swap their blurred preview for the local image
    }
  }

  markSeen(reel: Reel, item: StoryItem) {
    this.seenQueue[`${item.id}_${reel.id}`] = [`${item.taken_at}_${Math.floor(Date.now() / 1000)}`];
    item.viewer_has_seen = true;
    if (item.taken_at > reel.seen) {
      this.tray = this.tray.map(r => (r.id === reel.id ? { ...r, seen: Math.max(r.seen, item.taken_at) } : r));
      this.emit();
    }
    if (this.seenTimer) {
      clearTimeout(this.seenTimer);
    }
    this.seenTimer = setTimeout(() => this.flushSeen(), SEEN_FLUSH_MS);
  }

  flushSeen() {
    const reels = this.seenQueue;
    if (!Object.keys(reels).length) {
      return;
    }
    this.seenQueue = {};
    apiPost('/api/v1/media/seen/', { reels }).catch(() => {
      Object.assign(this.seenQueue, reels); // retry on next flush
    });
  }

  setLiked(item: StoryItem, liked: boolean) {
    item.has_liked = liked;
    this.emit();
    apiPost(`/api/v1/story_interactions/${liked ? 'send' : 'unsend'}_story_like/`, { media_id: item.id }).catch(
      () => {},
    );
  }

  reply(item: StoryItem, text: string) {
    return apiPost('/api/v1/direct_v2/threads/broadcast/reel_share/', { media_id: item.id, text });
  }

  /** Upload bytes only (rupload). */
  async uploadBytes(fileUri: string) {
    const uploadId = `${Date.now()}${Math.floor(Math.random() * 1e6)}`;
    await apiUpload(`/api/v1/rupload_igphoto/${uploadId}/`, fileUri);
    return uploadId;
  }

  /** rupload -> configure_to_story -> refresh own reel. */
  async uploadStory(
    fileUri: string,
    ownerId: number,
    onStage?: (s: 'uploading' | 'processing') => void,
    extra: Record<string, unknown> = {},
  ) {
    onStage?.('uploading');
    const uploadId = await this.uploadBytes(fileUri);
    return this.publishStory({ upload_id: uploadId, ...extra }, ownerId, onStage);
  }

  /** configure_to_story -> refresh own reel. Also used directly for Create-mode and Layout stories (the server renders those). */
  async publishStory(body: Record<string, unknown>, ownerId: number, onStage?: (s: 'uploading' | 'processing') => void) {
    const { media } = await apiPostJson<{ media: StoryItem }>('/api/v1/media/configure_to_story/', body);
    onStage?.('processing');
    await this.loadTray();
    await this.refreshReel(ownerId);
    return (this.items.get(ownerId) ?? []).find(it => it.id === media.id) ?? media;
  }

  /** Re-fetch one reel even if hydrated (ETag turns an unchanged reel into a cheap 304). */
  async refreshReel(reelId: number) {
    const { data } = await apiGet<ReelsMediaResponse>(`/api/v1/feed/reels_media/?reel_ids=${reelId}`);
    const reel = data.reels[String(reelId)];
    if (reel?.items) {
      this.items.set(reelId, reel.items);
    } else {
      this.items.delete(reelId);
    }
    this.emit();
  }

  /** Owner-only delete; then refresh the tray and the reel so every screen drops the story. */
  async deleteStory(item: StoryItem, ownerId: number) {
    const res = await apiPost<{ did_delete?: boolean }>(`/api/v1/media/${item.id}/delete/`, {});
    if (!res.did_delete) {
      throw new Error('delete failed');
    }
    await this.loadTray().catch(logError('Refreshing the story tray'));
    await this.refreshReel(ownerId);
  }

  reorderAfterViewing() {
    const unseen = this.tray.filter(r => !this.isSeen(r));
    const seen = this.tray.filter(r => this.isSeen(r));
    this.tray = [...unseen, ...seen];
    this.emit();
  }

  nativeStats() {
    try {
      return JSON.parse(NativeIGMediaCache.getStats());
    } catch {
      return {};
    }
  }
}

export const storyStore = new StoryStore();

export function timeAgo(ts: number) {
  const s = Math.max(1, Math.floor(Date.now() / 1000) - ts);
  if (s < 60) {
    return `${s}s`;
  }
  if (s < 3600) {
    return `${Math.floor(s / 60)}m`;
  }
  if (s < 86400) {
    return `${Math.floor(s / 3600)}h`;
  }
  return `${Math.floor(s / 86400)}d`;
}

export function compactCount(n: number) {
  if (n >= 1_000_000) {
    return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  }
  if (n >= 1_000) {
    return `${(n / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  }
  return String(n);
}
