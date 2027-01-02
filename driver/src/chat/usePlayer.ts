import type { AudioPlayer } from 'expo-audio';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Message } from '../lib/types';
import { audio, soundOf } from '../lib/voice';

/** Plays one voice message at a time. When it ends, `next` may name the one to go on with. */
export function usePlayer(next: (after: Message) => Message | undefined, onError: () => void) {
  const player = useRef<AudioPlayer | null>(null);
  const current = useRef<Message | null>(null);
  const callbacks = useRef({ next, onError });
  callbacks.current = { next, onError };
  const [state, setState] = useState<{ id: number; progress: number; playing: boolean } | null>(null);

  const stop = useCallback(() => {
    player.current?.pause();
    current.current = null;
    setState(null);
  }, []);

  const start = useCallback(async (message: Message) => {
    if (!audio) return;
    current.current = message;
    setState({ id: message.id, progress: 0, playing: true });
    try {
      const source = await soundOf(message.audio_path!);
      if (current.current !== message) return; // another one was chosen while this was loading
      if (!player.current) {
        await audio.setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'duckOthers', allowsRecording: false });
        player.current = audio.createAudioPlayer(null, { updateInterval: 100 });
        player.current.addListener('playbackStatusUpdate', (status) => {
          const playing = current.current;
          if (!playing) return;
          if (status.error) {
            stop();
            return callbacks.current.onError();
          }
          if (status.didJustFinish) {
            const following = callbacks.current.next(playing);
            return following ? void start(following) : stop();
          }
          setState({ id: playing.id, progress: status.duration ? Math.min(1, status.currentTime / status.duration) : 0, playing: status.playing || status.isBuffering });
        });
      }
      player.current.replace(source);
      player.current.play();
    } catch {
      if (current.current !== message) return;
      stop();
      callbacks.current.onError();
    }
  }, [stop]);

  const toggle = useCallback((message: Message) => {
    if (current.current?.id !== message.id) return void start(message);
    if (state?.playing) player.current?.pause();
    else player.current?.play();
  }, [start, state?.playing]);

  useEffect(() => () => {
    current.current = null;
    player.current?.remove();
  }, []);

  return { state, toggle, stop };
}
