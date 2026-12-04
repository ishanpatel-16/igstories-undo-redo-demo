#import "RCTNativeIGMediaCache.h"

#import <atomic>
#import <memory>

static NSUInteger const kIGMemoryCapacity = 64 * 1024 * 1024;
static NSUInteger const kIGDiskCapacity = 512 * 1024 * 1024;

@implementation RCTNativeIGMediaCache {
  NSURLSession *_session;
  std::atomic<NSInteger> _prefetched;
  std::atomic<NSInteger> _alreadyCached;
  std::atomic<NSInteger> _failed;
}

+ (NSString *)moduleName
{
  return @"NativeIGMediaCache";
}

+ (void)initialize
{
  if (self == [RCTNativeIGMediaCache class]) {
    // Give the process a large URL cache. RN's RCTHTTPRequestHandler uses a default
    // session configuration, which reads/writes NSURLCache.sharedURLCache, so <Image>
    // loads hit whatever we prefetch here (the CDN sends max-age=1209600).
    NSURLCache *cache = [[NSURLCache alloc] initWithMemoryCapacity:kIGMemoryCapacity
                                                      diskCapacity:kIGDiskCapacity
                                                          diskPath:@"ig_media_cache"];
    [NSURLCache setSharedURLCache:cache];
  }
}

- (instancetype)init
{
  if (self = [super init]) {
    NSURLSessionConfiguration *config = [NSURLSessionConfiguration defaultSessionConfiguration];
    config.URLCache = [NSURLCache sharedURLCache];
    config.requestCachePolicy = NSURLRequestUseProtocolCachePolicy;
    config.HTTPMaximumConnectionsPerHost = 4;
    config.networkServiceType = NSURLNetworkServiceTypeResponsiveData;
    _session = [NSURLSession sessionWithConfiguration:config];
  }
  return self;
}

- (std::shared_ptr<facebook::react::TurboModule>)getTurboModule:
    (const facebook::react::ObjCTurboModule::InitParams &)params
{
  return std::make_shared<facebook::react::NativeIGMediaCacheSpecJSI>(params);
}

#pragma mark - Prefetch

- (BOOL)_isCachedURL:(NSURL *)url
{
  NSURLRequest *request = [NSURLRequest requestWithURL:url];
  return [[NSURLCache sharedURLCache] cachedResponseForRequest:request] != nil;
}

- (void)prefetch:(NSArray *)urls resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  dispatch_group_t group = dispatch_group_create();
  auto newlyCached = std::make_shared<std::atomic<NSInteger>>(0);
  for (id raw in urls) {
    if (![raw isKindOfClass:[NSString class]]) {
      continue;
    }
    NSURL *url = [NSURL URLWithString:raw];
    if (!url) {
      continue;
    }
    if ([self _isCachedURL:url]) {
      _alreadyCached++;
      continue;
    }
    NSMutableURLRequest *request = [NSMutableURLRequest requestWithURL:url];
    request.networkServiceType = NSURLNetworkServiceTypeBackground; // don't compete with on-screen loads
    dispatch_group_enter(group);
    NSURLSessionDataTask *task =
        [_session dataTaskWithRequest:request
                    completionHandler:^(NSData *data, NSURLResponse *response, NSError *error) {
                      NSHTTPURLResponse *http = (NSHTTPURLResponse *)response;
                      if (!error && data && http.statusCode == 200) {
                        // Store explicitly so the entry exists even if the session skipped caching.
                        NSCachedURLResponse *cached = [[NSCachedURLResponse alloc] initWithResponse:response data:data];
                        [[NSURLCache sharedURLCache] storeCachedResponse:cached forRequest:request];
                        self->_prefetched++;
                        (*newlyCached)++;
                      } else {
                        self->_failed++;
                      }
                      dispatch_group_leave(group);
                    }];
    task.priority = NSURLSessionTaskPriorityLow;
    [task resume];
  }
  dispatch_group_notify(group, dispatch_get_global_queue(QOS_CLASS_UTILITY, 0), ^{
    resolve(@(newlyCached->load()));
  });
}

- (NSNumber *)isCached:(NSString *)url
{
  NSURL *u = [NSURL URLWithString:url];
  return @(u != nil && [self _isCachedURL:u]);
}

#pragma mark - Tray persistence

- (NSURL *)_trayFileURL
{
  NSURL *caches = [[NSFileManager defaultManager] URLsForDirectory:NSCachesDirectory inDomains:NSUserDomainMask].firstObject;
  return [caches URLByAppendingPathComponent:@"ig_reels_tray.json"];
}

- (void)persistTray:(NSString *)json
{
  NSData *data = [json dataUsingEncoding:NSUTF8StringEncoding];
  [data writeToURL:[self _trayFileURL] options:NSDataWritingAtomic error:nil];
}

- (NSString *_Nullable)readPersistedTray
{
  NSData *data = [NSData dataWithContentsOfURL:[self _trayFileURL]];
  return data ? [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding] : nil;
}

#pragma mark - Diagnostics

- (NSString *)getStats
{
  NSDictionary *stats = @{
    @"platform" : @"ios-nsurlcache",
    @"prefetched" : @(_prefetched.load()),
    @"alreadyCached" : @(_alreadyCached.load()),
    @"failed" : @(_failed.load()),
    @"diskBytes" : @([NSURLCache sharedURLCache].currentDiskUsage),
  };
  NSData *json = [NSJSONSerialization dataWithJSONObject:stats options:0 error:nil];
  return [[NSString alloc] initWithData:json encoding:NSUTF8StringEncoding];
}

- (void)clear
{
  [[NSURLCache sharedURLCache] removeAllCachedResponses];
  [[NSFileManager defaultManager] removeItemAtURL:[self _trayFileURL] error:nil];
}

@end
