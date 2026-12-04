// HTTP client for the Django API (the i.instagram.com equivalent).
// iOS simulator reaches the Mac on localhost; the Android emulator does too
// once `adb reverse tcp:8000 tcp:8000` (done by the start script).
import { Platform } from 'react-native';

export const API_BASE = 'http://localhost:8000';
const DEMO_TOKEN = 'demo-viewer-token';
// The real apps send their app id + capabilities on every request.
const APP_ID = Platform.OS === 'ios' ? '124024574287414' : '567067343352427';

interface CacheEntry {
  etag: string;
  body: unknown;
}
const etagCache = new Map<string, CacheEntry>();

export interface ApiMeta {
  status: number;
  cache: string | null; // X-IG-Cache header from Django (L1/L2/MISS/PARTIAL)
  revalidated: boolean;
}

function headers(extra: Record<string, string> = {}) {
  return {
    Authorization: `Bearer IGT:2:${DEMO_TOKEN}`,
    'X-IG-App-ID': APP_ID,
    'X-IG-Capabilities': '3brTv10=',
    'X-IG-Connection-Type': 'WIFI',
    'User-Agent': `Instagram 400.0.0.0 ${Platform.OS === 'ios' ? 'iPhone' : 'Android'} (demo)`,
    ...extra,
  };
}

export function seedEtag(path: string, etag: string, body: unknown) {
  etagCache.set(path, { etag, body });
}

export async function apiGet<T>(path: string): Promise<{ data: T; meta: ApiMeta; etag: string | null }> {
  const cached = etagCache.get(path);
  const res = await fetch(API_BASE + path, {
    headers: headers(cached ? { 'If-None-Match': cached.etag } : {}),
  });
  const meta: ApiMeta = { status: res.status, cache: res.headers.get('X-IG-Cache'), revalidated: false };
  if (res.status === 304 && cached) {
    meta.revalidated = true;
    return { data: cached.body as T, meta, etag: cached.etag };
  }
  if (!res.ok) {
    throw new Error(`GET ${path} -> ${res.status}`);
  }
  const body = (await res.json()) as T;
  const etag = res.headers.get('ETag');
  if (etag) {
    etagCache.set(path, { etag, body });
  }
  return { data: body, meta, etag };
}

/** Mobile clients post form-encoded `signed_body=SIGNATURE.<json>` like the real apps. */
export async function apiPost<T>(path: string, body: Record<string, unknown>): Promise<T> {
  const res = await fetch(API_BASE + path, {
    method: 'POST',
    headers: headers({ 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' }),
    body: `signed_body=SIGNATURE.${encodeURIComponent(JSON.stringify(body))}`,
  });
  return (await res.json()) as T;
}

/** Multipart upload of a local file:// image to rupload_igphoto. */
export async function apiUpload<T>(path: string, fileUri: string): Promise<T> {
  const form = new FormData();
  form.append('photo', { uri: fileUri, name: 'story.jpg', type: 'image/jpeg' } as unknown as Blob);
  const res = await fetch(API_BASE + path, { method: 'POST', headers: headers(), body: form });
  const body = (await res.json()) as T & { message?: string };
  if (!res.ok) {
    throw new Error(body.message ?? `upload failed (${res.status})`);
  }
  return body;
}

/** JSON POST (used by configure_to_story, which takes structured params). */
export async function apiPostJson<T>(path: string, body: Record<string, unknown>): Promise<T> {
  const res = await fetch(API_BASE + path, {
    method: 'POST',
    headers: headers({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(body),
  });
  const out = (await res.json()) as T & { message?: string };
  if (!res.ok) {
    throw new Error(out.message ?? `request failed (${res.status})`);
  }
  return out;
}
