// Thin HTTP client. Mirrors what instagram.com sends: same-origin /api/v1 calls
// with the app id header, plus ETag revalidation for GETs.

const DEMO_TOKEN = 'demo-viewer-token'
const IG_WEB_APP_ID = '936619743392459'

interface CachedResponse {
  etag: string
  body: unknown
}

// In-memory ETag cache. A few long-lived keys (the tray) are also persisted so
// a reload paints instantly from the last response, then revalidates.
const etagCache = new Map<string, CachedResponse>()
const PERSISTED_PREFIX = 'ig.http.'

function readPersisted(url: string): CachedResponse | undefined {
  try {
    const raw = localStorage.getItem(PERSISTED_PREFIX + url)
    return raw ? (JSON.parse(raw) as CachedResponse) : undefined
  } catch {
    return undefined
  }
}

function writePersisted(url: string, value: CachedResponse) {
  try {
    localStorage.setItem(PERSISTED_PREFIX + url, JSON.stringify(value))
  } catch {
    /* storage full or blocked: memory cache still works */
  }
}

export interface ApiMeta {
  status: number
  cache: string | null // X-IG-Cache from Django (L1/L2/MISS/PARTIAL)
  fromRevalidation: boolean
}

function headers(extra: Record<string, string> = {}) {
  return {
    Authorization: `Bearer IGT:2:${DEMO_TOKEN}`,
    'X-IG-App-ID': IG_WEB_APP_ID,
    'X-Requested-With': 'XMLHttpRequest',
    ...extra,
  }
}

export function getCachedSnapshot<T>(path: string): T | undefined {
  const hit = etagCache.get(path) ?? readPersisted(path)
  return hit?.body as T | undefined
}

export async function apiGet<T>(path: string, opts: { persist?: boolean } = {}): Promise<{ data: T; meta: ApiMeta }> {
  const cached = etagCache.get(path) ?? (opts.persist ? readPersisted(path) : undefined)
  const res = await fetch(path, {
    headers: headers(cached ? { 'If-None-Match': cached.etag } : {}),
    cache: 'no-store', // we do revalidation ourselves
  })
  const meta: ApiMeta = { status: res.status, cache: res.headers.get('X-IG-Cache'), fromRevalidation: false }
  if (res.status === 304 && cached) {
    meta.fromRevalidation = true
    return { data: cached.body as T, meta }
  }
  if (!res.ok) throw new Error(`GET ${path} -> ${res.status}`)
  const body = (await res.json()) as T
  const etag = res.headers.get('ETag')
  if (etag) {
    const entry = { etag, body }
    etagCache.set(path, entry)
    if (opts.persist) writePersisted(path, entry)
  }
  return { data: body, meta }
}

export async function apiPost<T>(path: string, body: unknown, opts: { keepalive?: boolean } = {}): Promise<T> {
  const res = await fetch(path, {
    method: 'POST',
    headers: headers({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(body),
    keepalive: opts.keepalive,
  })
  return (await res.json()) as T
}

/** Raw upload (multipart) used by rupload_igphoto. */
export async function apiUpload<T>(path: string, file: Blob, filename = 'photo.jpg'): Promise<T> {
  const form = new FormData()
  form.append('photo', file, filename)
  const res = await fetch(path, { method: 'POST', headers: headers(), body: form })
  const body = (await res.json()) as T
  if (!res.ok) throw new Error((body as { message?: string }).message ?? `upload failed (${res.status})`)
  return body
}
