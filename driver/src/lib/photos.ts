import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { supabase } from './supabase';

export const BUCKET = 'truck-photos';
/** Private: only the driver and the admins can open these. */
export const DOCUMENTS = 'driver-documents';

export type Source = 'camera' | 'library';

/** The chosen photo's address on the phone, or null when the driver changed their mind. */
export async function pickPhoto(source: Source): Promise<string | null> {
  if (source === 'camera' && !(await ImagePicker.requestCameraPermissionsAsync()).granted) throw new Error('no_camera');
  const open = source === 'camera' ? ImagePicker.launchCameraAsync : ImagePicker.launchImageLibraryAsync;
  const result = await open({ mediaTypes: ['images'] });
  return result.canceled ? null : result.assets[0].uri;
}

export async function uploadPhoto(bucket: string, userId: string, uri: string, width: number, name = ''): Promise<string> {
  const image = await ImageManipulator.manipulate(uri).resize({ width }).renderAsync();
  const small = await image.saveAsync({ compress: 0.75, format: SaveFormat.JPEG });
  const bytes = await (await fetch(small.uri)).arrayBuffer();
  const path = `${userId}/${name}${Date.now()}.jpg`;
  const { error } = await supabase.storage.from(bucket).upload(path, bytes, { contentType: 'image/jpeg' });
  if (error) throw error;
  return path;
}

/** Removes the driver's uploaded files except `keep`. The database also keeps the truck photo their profile uses. */
export async function removePhotos(bucket: string, userId: string, keep: string[] = []) {
  const files = supabase.storage.from(bucket);
  const { data, error } = await files.list(userId);
  if (error) throw error;
  const old = data.map((f) => `${userId}/${f.name}`).filter((path) => !keep.includes(path));
  if (!old.length) return;
  const removed = await files.remove(old);
  if (removed.error) throw removed.error;
}
