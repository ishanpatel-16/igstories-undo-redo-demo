#import <Foundation/Foundation.h>
#import <IGDemoSpecs/IGDemoSpecs.h>

NS_ASSUME_NONNULL_BEGIN

/// Story media cache for iOS. Prefetches CDN renditions into the shared
/// NSURLCache, which React Native's image loader reads through, and persists
/// the last reels_tray response for instant cold starts.
@interface RCTNativeIGMediaCache : NSObject <NativeIGMediaCacheSpec>
@end

NS_ASSUME_NONNULL_END
