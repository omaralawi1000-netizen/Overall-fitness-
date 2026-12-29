/**
 * The photos sent to the Coach, on the phone: taken or chosen, made small, and kept beside the talk for as long as their message is in it.
 * They leave the phone only with the message they came with, straight to Claude (docs/coach/IN-APP.md, "Photos").
 */
import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { getPendingResultAsync, launchCameraAsync, launchImageLibraryAsync, requestCameraPermissionsAsync, type ImagePickerAsset, type ImagePickerResult } from 'expo-image-picker';
import type { Photo } from '../../coach/photo';

/** the longest side: small print on a label still reads, and a picture costs well under a cent */
const LONGEST = 1400;
const folder = () => new Directory(Paths.document, 'coach-photos');

/** the picture as it is sent, in the app's own folder. Read in small from the start: a full photo of 200 megapixels doesn't fit in the phone's memory */
async function keepSmall({ uri, exif }: ImagePickerAsset): Promise<string> {
  const small = await (await ImageManipulator.manipulate(uri, { maxWidth: LONGEST, maxHeight: LONGEST }).renderAsync()).saveAsync({ format: SaveFormat.JPEG, compress: 0.8 });
  folder().create({ intermediates: true, idempotent: true });
  // the camera writes "2026:12:20 19:10:05" in the picture; making it small loses that, so the name carries it
  const [, y, m, d, h, min] = /^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d)/.exec(String(exif?.DateTimeOriginal ?? '')) ?? [];
  const to = new File(folder(), `${Date.now()}${y ? `-${y}${m}${d}${h}${min}` : ''}.jpg`);
  await new File(small.uri).move(to);
  try { new File(uri).delete(); } catch { /* the full-size copy sits in the cache, which Android empties itself */ }
  return to.uri;
}
const chosen = async (r: ImagePickerResult | null) => (r && !r.canceled && r.assets[0] ? keepSmall(r.assets[0]) : null);
const PICTURE = { mediaTypes: ['images' as const], quality: 1, exif: true };

/** where the new photo is kept; null when they turned back, 'no camera' when the phone may not use it */
export async function newPhoto(from: 'camera' | 'phone'): Promise<string | null | 'no camera'> {
  if (from === 'phone') return chosen(await launchImageLibraryAsync(PICTURE));
  if (!(await requestCameraPermissionsAsync()).granted) return 'no camera';
  return chosen(await launchCameraAsync(PICTURE));
}
/** the photo Android took while it had put the app itself away */
export async function lostPhoto(): Promise<string | null> {
  const r = await getPendingResultAsync().catch(() => null);
  return r && 'canceled' in r ? chosen(r) : null;
}

export async function readPhoto(where: string): Promise<Photo | undefined> {
  const [, y, m, d, h, min] = /-(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)\.jpg$/.exec(where) ?? [];
  try { return { data: await new File(where).base64(), type: 'image/jpeg', ...(y ? { taken: `${y}-${m}-${d} ${h}:${min}` } : {}) }; } catch { return undefined; /* gone from the phone: the words go alone */ }
}
/** the photos no message shows any more */
export function tidyPhotos(used: (string | undefined)[]) {
  try { for (const f of folder().exists ? folder().list() : []) if (f instanceof File && !used.includes(f.uri)) f.delete(); } catch { /* next time */ }
}
