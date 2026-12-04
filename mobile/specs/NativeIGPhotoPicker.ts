/**
 * TurboModule spec for picking a photo to post as a story.
 *   iOS     -> PHPickerViewController (no photo-library permission needed)
 *   Android -> system Photo Picker (ACTION_PICK_IMAGES), GET_CONTENT fallback
 * The native side re-encodes to a JPEG (longest side <= 2160 px) in the app cache and
 * resolves with its file:// URI, or null if the user cancelled.
 */
import type { TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

export interface PickedImage {
  uri: string;
  width: number;
  height: number;
}

export interface Spec extends TurboModule {
  pickImage(): Promise<PickedImage | null>;
}

export default TurboModuleRegistry.getEnforcing<Spec>('NativeIGPhotoPicker');
