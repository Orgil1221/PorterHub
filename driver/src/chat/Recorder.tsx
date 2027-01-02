import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Pressable, Text, Vibration, View } from 'react-native';
import { audio, MAX_SECONDS } from '../lib/voice';
import { colors, styles } from '../ui';
import { length, Wave } from './Bubble';

export type Recording = { uri: string; seconds: number; levels: number[] };

const TICK_MS = 100;
const SHORTEST_MS = 700;
const BARS = 32;
/** Speech is enough: about 6 KB a second, so it also goes out on a weak connection. */
const QUALITY = audio && { ...audio.RecordingPresets.HIGH_QUALITY, numberOfChannels: 1, bitRate: 48_000, isMeteringEnabled: true };

/** The loudest moment of each of `BARS` equal parts. */
function summary(levels: number[]) {
  const bars = Math.min(BARS, levels.length);
  return Array.from({ length: bars }, (_, i) =>
    Math.max(...levels.slice(Math.floor((i * levels.length) / bars), Math.max(Math.floor(((i + 1) * levels.length) / bars), Math.floor((i * levels.length) / bars) + 1))));
}

/**
 * Starts recording as soon as it is on screen. One tap anywhere on the large button sends, so a driver need not look or hold.
 * When time runs out, or the app goes to the background, it stops and waits: nothing is sent without that tap.
 */
export function Recorder({ onSend, onClose, onError }: { onSend: (recording: Recording) => Promise<boolean>; onClose: () => void; onError: (text: string) => void }) {
  const recorder = audio!.useAudioRecorder(QUALITY!);
  const [phase, setPhase] = useState<'starting' | 'recording' | 'ready' | 'sending'>('starting');
  const [ms, setMs] = useState(0);
  const [levels, setLevels] = useState<number[]>([]);
  const taken = useRef({ ms: 0, levels: [] as number[], stopped: false });
  const callbacks = useRef({ onClose, onError });
  callbacks.current = { onClose, onError };

  const stop = useRef(async () => {
    if (taken.current.stopped) return;
    taken.current.stopped = true;
    await recorder.stop();
    await audio!.setAudioModeAsync({ allowsRecording: false, interruptionMode: 'duckOthers' });
  }).current;

  useEffect(() => {
    let gone = false;
    let timer: ReturnType<typeof setInterval> | undefined;
    const finish = async () => {
      clearInterval(timer);
      await stop().catch(() => {});
      if (!gone) setPhase((now) => (now === 'recording' ? 'ready' : now));
    };
    (async () => {
      await audio!.setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true, interruptionMode: 'doNotMix' });
      await recorder.prepareToRecordAsync();
      if (gone) return;
      recorder.record();
      Vibration.vibrate(60);
      setPhase('recording');
      timer = setInterval(() => {
        const now = recorder.getStatus();
        if (!now.isRecording && taken.current.ms > 0) return void finish(); // a phone call took the microphone
        taken.current.ms = Math.max(taken.current.ms, now.durationMillis);
        taken.current.levels.push(Math.round(Math.min(100, Math.max(0, ((now.metering ?? -60) + 50) * 2.2))));
        setMs(taken.current.ms);
        setLevels(taken.current.levels.slice(-BARS));
        if (taken.current.ms >= MAX_SECONDS * 1000) {
          Vibration.vibrate([0, 80, 80, 80]);
          finish();
        }
      }, TICK_MS);
    })().catch(() => {
      if (gone) return;
      callbacks.current.onError('Бичлэг эхэлсэнгүй. Микрофоныг өөр апп ашиглаж байж магадгүй.');
      callbacks.current.onClose();
    });
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background') finish();
    });
    return () => {
      gone = true;
      clearInterval(timer);
      sub.remove();
      if (!taken.current.stopped) audio!.setAudioModeAsync({ allowsRecording: false, interruptionMode: 'duckOthers' }).catch(() => {});
    };
  }, [recorder, stop]);

  const send = async () => {
    if (taken.current.ms < SHORTEST_MS) {
      onError('Хэт богино байна. Товшоод ярь, дуусаад дахин товш.');
      return onClose();
    }
    setPhase('sending');
    try {
      await stop();
      Vibration.vibrate(40);
      const uri = recorder.uri;
      if (!uri) throw new Error('no file');
      const seconds = Math.min(MAX_SECONDS, Math.max(1, Math.round(taken.current.ms / 1000)));
      if (await onSend({ uri, seconds, levels: summary(taken.current.levels) })) return onClose();
    } catch {
      onError('Дуут мессеж илгээгдсэнгүй. Дахин оролдоно уу.');
    }
    setPhase('ready');
  };

  const live = phase === 'recording' || phase === 'starting';
  return (
    <View style={{ gap: 12 }}>
      <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 4 }}>
        <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: live ? '#e5342a' : colors.muted, opacity: live && Math.floor(ms / 500) % 2 ? 0.35 : 1 }} />
        <Text style={[styles.subtitle, { minWidth: 46, fontVariant: ['tabular-nums'] }]}>{length(ms / 1000)}</Text>
        <Wave levels={[...Array(Math.max(0, BARS - levels.length)).fill(0), ...levels]} strong={live ? '#e5342a' : colors.muted} soft={colors.line} height={36} />
      </View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Бичлэгийг устгах"
          disabled={phase === 'sending'}
          onPress={onClose}
          style={({ pressed }) => [{ width: 84, height: 84, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: '#fbeae9' }, pressed && styles.pressed]}
        >
          <Ionicons name="trash" size={30} color={colors.red} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Дуут мессеж илгээх"
          accessibilityState={{ busy: phase === 'sending' }}
          disabled={phase === 'starting' || phase === 'sending'}
          onPress={send}
          style={({ pressed }) => [{ flex: 1, height: 84, borderRadius: 26, flexDirection: 'row', gap: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.green }, pressed && styles.pressed]}
        >
          {phase === 'sending' ? <ActivityIndicator color={colors.white} /> : (
            <>
              <Ionicons name="send" size={28} color={colors.white} />
              <Text style={[styles.title, { color: colors.white }]}>Илгээх</Text>
            </>
          )}
        </Pressable>
      </View>
      {phase === 'ready' && <Text style={[styles.muted, { textAlign: 'center' }]}>Бичлэг зогссон. Илгээх эсвэл устгахаа сонгоно уу.</Text>}
    </View>
  );
}
