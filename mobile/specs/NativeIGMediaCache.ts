/**
 * TurboModule spec for the native story media cache.
 *
 * Implemented natively on each platform (like Instagram's own media/story
 * prefetchers, which live in native code rather than JS):
 *   iOS     -> ios/IGDemo/IGMediaCache/RCTNativeIGMediaCache.mm   (Objective-C++, NSURLCache)
 *   Android -> android/.../igdemo/mediacache/NativeIGMediaCacheModule.kt (Kotlin, Fresco pipeline)
 */
import type { TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

export interface Spec extends TurboModule {
  /** Download renditions into the same disk cache the <Image> component reads from. Resolves with #newly cached. */
  prefetch(urls: string[]): Promise<number>;
  /** Synchronous disk-cache probe (used to decide whether to show the blurred preview). */
  isCached(url: string): boolean;
  /** Persist the last reels_tray response (+ETag) so a cold start paints instantly. */
  persistTray(json: string): void;
  /** Synchronous read of the persisted tray, or null. */
  readPersistedTray(): string | null;
  /** JSON string: {prefetched, alreadyCached, failed, diskBytes} */
  getStats(): string;
  clear(): void;
}

export default TurboModuleRegistry.getEnforcing<Spec>('NativeIGMediaCache');
