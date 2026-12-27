import { Asset } from "expo-asset";
import { cacheDirectory, copyAsync, getInfoAsync, moveAsync } from "expo-file-system/legacy";
import type { ImageSource } from "expo-image";
import { Image } from "react-native";

import { ANIMATIONS, STILLS } from "./mediaFiles";

/** What `expo-image` draws for a bundled file. */
function source(file: number): ImageSource {
  return (Image.resolveAssetSource(file) ?? {}) as ImageSource;
}

/**
 * The moving picture of the exercise with this catalog id.
 */
export function animation(id: string): ImageSource {
  return source(ANIMATIONS[id]!);
}

/**
 * One whole frame of the animation, 128 px at its longest side.
 */
export function still(id: string): ImageSource {
  return source(STILLS[id]!);
}

/** The copies that are being made now, by catalog id. */
const copying = new Map<string, Promise<string>>();

/**
 * The address of the animation file on the phone. Calls for the same id at the same
 * moment share one promise, so that only one of them writes the file.
 */
export function animationUri(id: string): Promise<string> {
  let uri = copying.get(id);
  if (!uri) {
    uri = copyAnimation(id).finally(() => copying.delete(id));
    copying.set(id, uri);
  }
  return uri;
}

/**
 * In a release APK the asset is an Android resource and `localUri` is only its name, so
 * it is copied to the cache. `copyAsync` of the legacy file system reads a resource by that name.
 */
async function copyAnimation(id: string): Promise<string> {
  const [asset] = await Asset.loadAsync(ANIMATIONS[id]!);
  const { localUri, hash } = asset!;
  if (!localUri) throw new Error(`No animation file for ${id}`);
  if (localUri.startsWith("file://")) return localUri;

  // The hash makes a new copy when an update changes the animation.
  const file = `${cacheDirectory}${id}-${hash}.webp`;
  if (!(await getInfoAsync(file)).exists) {
    // A copy that stops halfway must not count as the file.
    await copyAsync({ from: localUri, to: `${file}.part` });
    await moveAsync({ from: `${file}.part`, to: file });
  }
  return file;
}
