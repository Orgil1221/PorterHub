import { requireOptionalNativeModule } from 'expo';
import { DEMO } from './demo';
import { demoSound, demoUpload } from './demoChat';
import { supabase } from './supabase';

/** Missing in a TeeverHub Dev app installed before voice messages existed: the chat then works without them. */
export const audio: typeof import('expo-audio') | null = requireOptionalNativeModule('ExpoAudio') ? require('expo-audio') : null;

const BUCKET = 'voice-messages';
export const MAX_SECONDS = 60;
const LINK_LASTS_S = 3600;
const links = new Map<string, { url: string; until: number }>();

/** What the player opens for a voice message. */
export async function soundOf(path: string): Promise<string | number> {
  if (DEMO) return demoSound(path);
  const known = links.get(path);
  if (known && known.until > Date.now()) return known.url;
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, LINK_LASTS_S);
  if (error) throw error;
  links.set(path, { url: data.signedUrl, until: Date.now() + (LINK_LASTS_S - 300) * 1000 });
  return data.signedUrl;
}

export async function uploadVoice(driverId: string, uri: string): Promise<string> {
  const path = `${driverId}/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.m4a`;
  if (DEMO) {
    demoUpload(path, uri);
    return path;
  }
  const bytes = await (await fetch(uri)).arrayBuffer();
  const { error } = await supabase.storage.from(BUCKET).upload(path, bytes, { contentType: 'audio/mp4' });
  if (error) throw error;
  return path;
}

/** For a recording whose message could not be sent. */
export const discardVoice = (path: string) => supabase.storage.from(BUCKET).remove([path]);

/** Removes every recording of a deleted account. Before that the server refuses to. */
export async function removeVoices(driverId: string) {
  const bucket = supabase.storage.from(BUCKET);
  for (;;) {
    const { data } = await bucket.list(driverId, { limit: 500 });
    if (!data?.length) return;
    const { data: removed } = await bucket.remove(data.map((f) => `${driverId}/${f.name}`));
    if (!removed?.length) return;
  }
}
