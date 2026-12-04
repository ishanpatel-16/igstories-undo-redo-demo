#import "RCTNativeIGPhotoPicker.h"

#import <PhotosUI/PhotosUI.h>
#import <React/RCTUtils.h>
#import <UniformTypeIdentifiers/UniformTypeIdentifiers.h>

static CGFloat const kIGMaxSide = 2160;
static NSInteger const kIGPresentRetries = 6;

@interface RCTNativeIGPhotoPicker () <PHPickerViewControllerDelegate, UIAdaptivePresentationControllerDelegate>
@end

/**
 * State rule: a pending promise is only "busy" while its picker is actually on screen.
 * Every path that can leave a promise without a delegate callback (UIKit refusing a
 * presentation mid-transition, an interrupted dismissal, the app being backgrounded to
 * Safari...) is recovered: either detected right after presenting, or treated as stale and
 * cancelled when the next pick request arrives.
 */
@implementation RCTNativeIGPhotoPicker {
  RCTPromiseResolveBlock _resolve;
  RCTPromiseRejectBlock _reject;
  __weak PHPickerViewController *_picker;
}

+ (NSString *)moduleName
{
  return @"NativeIGPhotoPicker";
}

- (std::shared_ptr<facebook::react::TurboModule>)getTurboModule:
    (const facebook::react::ObjCTurboModule::InitParams &)params
{
  return std::make_shared<facebook::react::NativeIGPhotoPickerSpecJSI>(params);
}

static BOOL IGIsOnScreen(UIViewController *vc)
{
  return vc != nil && vc.viewIfLoaded.window != nil && !vc.isBeingDismissed;
}

- (void)pickImage:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  dispatch_async(dispatch_get_main_queue(), ^{
    if (self->_resolve) {
      if (IGIsOnScreen(self->_picker)) {
        reject(@"E_BUSY", @"The photo picker is already open", nil);
        return;
      }
      // Stale: the previous picker is gone without telling us. Cancel it and carry on.
      [self _finish:nil error:nil];
    }
    self->_resolve = resolve;
    self->_reject = reject;

    PHPickerConfiguration *config = [[PHPickerConfiguration alloc] init];
    config.filter = [PHPickerFilter imagesFilter];
    config.selectionLimit = 1;
    config.preferredAssetRepresentationMode = PHPickerConfigurationAssetRepresentationModeCompatible;
    PHPickerViewController *picker = [[PHPickerViewController alloc] initWithConfiguration:config];
    picker.delegate = self;
    picker.modalPresentationStyle = UIModalPresentationPageSheet;
    picker.presentationController.delegate = self; // swipe-to-dismiss backstop
    self->_picker = picker;
    [self _present:picker attempt:0];
  });
}

/// Topmost view controller that is not in the middle of being dismissed.
- (UIViewController *)_presenter
{
  UIViewController *vc = RCTPresentedViewController();
  while (vc.isBeingDismissed && vc.presentingViewController) {
    vc = vc.presentingViewController;
  }
  return vc;
}

- (void)_present:(PHPickerViewController *)picker attempt:(NSInteger)attempt
{
  if (picker != _picker) {
    return; // superseded
  }
  UIViewController *presenter = [self _presenter];
  BOOL busy = presenter == nil || presenter.isBeingPresented || presenter.isBeingDismissed ||
      presenter.presentedViewController != nil || presenter.transitionCoordinator != nil;
  if (busy) {
    if (attempt >= kIGPresentRetries) {
      [self _finish:nil error:@"Couldn't open the photo picker. Please try again."];
      return;
    }
    // UIKit silently ignores presentations during a transition; wait for it to settle.
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(0.25 * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
      [self _present:picker attempt:attempt + 1];
    });
    return;
  }
  [presenter presentViewController:picker
                          animated:YES
                        completion:^{
                          if (picker == self->_picker && picker.presentingViewController == nil) {
                            [self _finish:nil error:@"Couldn't open the photo picker. Please try again."];
                          }
                        }];
  // If UIKit refused the presentation, the completion block may never run: verify shortly after.
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(1.0 * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
    if (picker == self->_picker && self->_resolve && picker.presentingViewController == nil) {
      [self _finish:nil error:@"Couldn't open the photo picker. Please try again."];
    }
  });
}

#pragma mark - PHPickerViewControllerDelegate

- (void)picker:(PHPickerViewController *)picker didFinishPicking:(NSArray<PHPickerResult *> *)results
{
  if (picker != _picker) {
    [picker dismissViewControllerAnimated:YES completion:nil];
    return;
  }
  PHPickerResult *result = results.firstObject;
  if (!result || ![result.itemProvider canLoadObjectOfClass:[UIImage class]]) {
    [picker dismissViewControllerAnimated:YES completion:^{
      [self _finish:nil error:nil]; // cancelled
    }];
    return;
  }
  // Take ownership of this request's callbacks so the module is immediately free for a new
  // pick; a slow image load can then never settle (or be cancelled by) a later request.
  RCTPromiseResolveBlock resolve = _resolve;
  RCTPromiseRejectBlock reject = _reject;
  _resolve = nil;
  _reject = nil;
  _picker = nil;

  // Settle only once BOTH the image is written and the picker has finished animating away:
  // JS typically presents the composer next, and UIKit ignores presentations mid-dismissal.
  dispatch_group_t done = dispatch_group_create();
  __block NSDictionary *file = nil;
  __block NSString *failure = nil;
  dispatch_group_enter(done);
  [picker dismissViewControllerAnimated:YES completion:^{
    dispatch_group_leave(done);
  }];
  dispatch_group_enter(done);
  [result.itemProvider loadObjectOfClass:[UIImage class]
                       completionHandler:^(id<NSItemProviderReading> object, NSError *error) {
                         UIImage *image = (UIImage *)object;
                         file = image ? [self _writeJPEG:image] : nil;
                         if (!file) {
                           failure = image ? @"Couldn't save that photo." : (error.localizedDescription ?: @"Couldn't load that photo.");
                         }
                         dispatch_group_leave(done);
                       }];
  dispatch_group_notify(done, dispatch_get_main_queue(), ^{
    if (file) {
      resolve(file);
    } else {
      reject(@"E_PICK", failure, nil);
    }
  });
}

#pragma mark - UIAdaptivePresentationControllerDelegate

- (void)presentationControllerDidDismiss:(UIPresentationController *)presentationController
{
  if (presentationController.presentedViewController == _picker) {
    [self _finish:nil error:nil];
  }
}

#pragma mark - Output

/// Downscale so the longest side <= 2160 px (bakes in orientation), write JPEG to Caches/.
- (NSDictionary *)_writeJPEG:(UIImage *)image
{
  CGSize size = image.size; // points, orientation-corrected
  CGFloat scale = MIN(1.0, kIGMaxSide / MAX(size.width * image.scale, size.height * image.scale));
  CGSize target = CGSizeMake(floor(size.width * image.scale * scale), floor(size.height * image.scale * scale));
  UIGraphicsImageRendererFormat *format = [UIGraphicsImageRendererFormat defaultFormat];
  format.scale = 1;
  format.opaque = YES;
  UIGraphicsImageRenderer *renderer = [[UIGraphicsImageRenderer alloc] initWithSize:target format:format];
  NSData *jpeg = [renderer JPEGDataWithCompressionQuality:0.9
                                                  actions:^(UIGraphicsImageRendererContext *ctx) {
                                                    [image drawInRect:CGRectMake(0, 0, target.width, target.height)];
                                                  }];
  NSURL *dir = [[NSFileManager defaultManager] URLsForDirectory:NSCachesDirectory inDomains:NSUserDomainMask].firstObject;
  NSURL *file = [dir URLByAppendingPathComponent:[NSString stringWithFormat:@"story_pick_%@.jpg", NSUUID.UUID.UUIDString]];
  if (![jpeg writeToURL:file atomically:YES]) {
    return nil;
  }
  return @{@"uri" : file.absoluteString, @"width" : @(target.width), @"height" : @(target.height)};
}

/// Settles the pending promise exactly once and clears all state (always on the main queue).
- (void)_finish:(NSDictionary *)value error:(NSString *)error
{
  void (^settle)(void) = ^{
    RCTPromiseResolveBlock resolve = self->_resolve;
    RCTPromiseRejectBlock reject = self->_reject;
    self->_resolve = nil;
    self->_reject = nil;
    self->_picker = nil;
    if (!resolve) {
      return;
    }
    if (error) {
      reject(@"E_PICK", error, nil);
    } else {
      resolve(value ?: (id)[NSNull null]);
    }
  };
  if ([NSThread isMainThread]) {
    settle();
  } else {
    dispatch_async(dispatch_get_main_queue(), settle);
  }
}

@end
