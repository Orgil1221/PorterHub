import { supabase } from './supabase';

export const BUCKET = 'truck-photos';

/** Removes the driver's uploaded files. The database keeps the one their profile uses. */
export async function removePhotos(userId: string) {
  const bucket = supabase.storage.from(BUCKET);
  const { data } = await bucket.list(userId);
  if (data?.length) await bucket.remove(data.map((f) => `${userId}/${f.name}`));
}
