// In-app browser state. Story links open inside Instagram (not the system browser) so the session
// stays on-platform: the link shim logs the tap, safety checks still apply, and time on page is recorded.
import { Platform } from 'react-native';
import { apiPostJson } from './api/client';
import { logError } from './logError';

export interface BrowserTarget {
  shimUrl: string; // what we load (shim -> safety check -> redirect)
  url: string; // the destination, for display + telemetry
  mediaId: string;
  openedAt: number;
}

type Listener = () => void;
let current: BrowserTarget | null = null;
const listeners = new Set<Listener>();
const emit = () => listeners.forEach(l => l());

export const inAppBrowser = {
  subscribe(fn: Listener) {
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  },
  get: () => current,
  open(shimUrl: string, url: string, surface: string) {
    const mediaId = (shimUrl.match(/[?&]m=([^&]+)/) ?? [])[1] ?? '';
    const sep = shimUrl.includes('?') ? '&' : '?';
    current = {
      shimUrl: `${shimUrl}${sep}s=${encodeURIComponent(surface)}&p=${Platform.OS}`,
      url,
      mediaId: decodeURIComponent(mediaId),
      openedAt: Date.now(),
    };
    emit();
  },
  close() {
    if (!current) {
      return;
    }
    const { url, mediaId, openedAt } = current;
    current = null;
    emit();
    // session telemetry: how long the viewer stayed on the linked page
    apiPostJson('/api/v1/link/session/', { url, media_id: mediaId, dwell_ms: Date.now() - openedAt }).catch(logError('Recording time on the linked page'));
  },
};
