import Ionicons from '@expo/vector-icons/Ionicons';
import { memo, useEffect, useRef } from 'react';
import { Animated, Pressable, Text, View } from 'react-native';
import type { Message } from '../lib/types';
import { colors, styles } from '../ui';
import { Avatar, tint } from './people';

const NEW_FOR_MS = 6000;
const ONLY_EMOJI = /^(?:\p{Extended_Pictographic}[\u{1F3FB}-\u{1F3FF}\uFE0F]*(?:\u200D\p{Extended_Pictographic}\uFE0F?)*\s*){1,3}$/u;

export const clock = (iso: string) => {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
export const length = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

/** Loudness as bars. The part already played is in the strong colour. */
export function Wave({ levels, progress = 1, strong, soft, height = 30 }: { levels: number[]; progress?: number; strong: string; soft: string; height?: number }) {
  return (
    <View style={{ flex: 1, height, flexDirection: 'row', alignItems: 'center', gap: 2, overflow: 'hidden' }}>
      {levels.map((level, i) => (
        <View key={i} style={{ flex: 1, maxWidth: 5, height: Math.max(4, (level / 100) * height), borderRadius: 3, backgroundColor: i / levels.length < progress ? strong : soft }} />
      ))}
    </View>
  );
}

type Props = {
  message: Message;
  me: string;
  /** The author's first message in a row shows their name, the last one their truck. */
  first: boolean;
  last: boolean;
  day: string | null;
  sound: { progress: number; playing: boolean } | null;
  onPlay: (message: Message) => void;
  onOptions: (message: Message) => void;
  onReact: (message: Message, emoji: string) => void;
};

export const Bubble = memo(function Bubble({ message, me, first, last, day, sound, onPlay, onOptions, onReact }: Props) {
  const mine = message.driver_id === me;
  const arriving = useRef(Date.now() - Date.parse(message.created_at) < NEW_FOR_MS).current;
  const scale = useRef(new Animated.Value(arriving ? 0.7 : 1)).current;
  useEffect(() => {
    Animated.spring(scale, { toValue: 1, friction: 6, useNativeDriver: true }).start();
  }, [scale]);

  const big = !message.audio_path && ONLY_EMOJI.test(message.body);
  const reactions = new Map<string, string[]>();
  for (const r of message.message_reactions) reactions.set(r.emoji, [...(reactions.get(r.emoji) ?? []), r.driver_id]);
  const faint = mine ? '#d5e0fb' : colors.muted;
  const time = <Text style={[styles.muted, { fontSize: 12, lineHeight: 16, color: big ? colors.muted : faint }]}>{clock(message.created_at)}</Text>;

  return (
    <View style={{ paddingTop: first ? 12 : 3 }}>
      {day && (
        <Text style={[styles.label, { alignSelf: 'center', marginBottom: 10, paddingHorizontal: 12, paddingVertical: 4, borderRadius: 12, overflow: 'hidden', fontSize: 13, color: colors.muted, backgroundColor: colors.white }]}>
          {day}
        </Text>
      )}
      <Animated.View style={{ flexDirection: 'row', justifyContent: mine ? 'flex-end' : 'flex-start', gap: 8, transform: [{ scale }] }}>
        {!mine && <View style={{ width: 40, justifyContent: 'flex-end' }}>{last && <Avatar id={message.driver_id} />}</View>}
        <View style={{ maxWidth: '78%', alignItems: mine ? 'flex-end' : 'flex-start' }}>
          {!mine && first && <Text numberOfLines={1} style={[styles.label, { marginLeft: 6, marginBottom: 3, fontSize: 14, color: tint(message.driver_id)[0] }]}>{message.author_name}</Text>}
          <Pressable
            accessibilityHint="Удаан дарж хариу өгнө"
            onLongPress={() => onOptions(message)}
            delayLongPress={280}
            style={({ pressed }) => [
              big
                ? { gap: 2 }
                : {
                    borderRadius: 20, paddingHorizontal: 14, paddingVertical: 9,
                    [mine ? 'borderBottomRightRadius' : 'borderBottomLeftRadius']: last ? 6 : 20,
                    backgroundColor: mine ? colors.blue : colors.white, boxShadow: '0 1px 2px #16203a14',
                  },
              pressed && { opacity: 0.85 },
            ]}
          >
            {message.audio_path ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, width: 230 }}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={sound?.playing ? 'Түр зогсоох' : `Дуут мессеж сонсох, ${message.audio_seconds} секунд`}
                  hitSlop={10}
                  onPress={() => onPlay(message)}
                  style={{ width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: mine ? colors.white : colors.blue }}
                >
                  <Ionicons name={sound?.playing ? 'pause' : 'play'} size={26} color={mine ? colors.blue : colors.white} style={sound?.playing ? undefined : { marginLeft: 3 }} />
                </Pressable>
                <View style={{ flex: 1, gap: 2 }}>
                  <Wave
                    levels={message.audio_levels?.length ? message.audio_levels : Array(24).fill(40)}
                    progress={sound ? sound.progress : 1}
                    strong={mine ? colors.white : colors.blue}
                    soft={mine ? '#7f9de6' : '#c3d0ee'}
                  />
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <Text style={[styles.muted, { fontSize: 12, lineHeight: 16, color: faint }]}>{length((message.audio_seconds ?? 0) * (sound ? 1 - sound.progress : 1))}</Text>
                    {time}
                  </View>
                </View>
              </View>
            ) : (
              <>
                <Text style={big ? { fontSize: 46, lineHeight: 58 } : [styles.text, mine && { color: colors.white }]}>{message.body}</Text>
                <View style={{ alignSelf: 'flex-end' }}>{time}</View>
              </>
            )}
          </Pressable>
          {reactions.size > 0 && (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: -4, marginHorizontal: 8 }}>
              {[...reactions].map(([emoji, who]) => {
                const chosen = who.includes(me);
                return (
                  <Pressable
                    key={emoji}
                    accessibilityRole="button"
                    accessibilityLabel={`${emoji} ${who.length}`}
                    accessibilityState={{ selected: chosen }}
                    hitSlop={8}
                    onPress={() => onReact(message, emoji)}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 14, borderWidth: 1.5, borderColor: chosen ? colors.blue : colors.ground, backgroundColor: chosen ? '#e4ecff' : colors.white }}
                  >
                    <Text style={{ fontSize: 15, lineHeight: 21 }}>{emoji}</Text>
                    <Text style={[styles.label, { fontSize: 13, color: chosen ? colors.blue : colors.muted }]}>{who.length}</Text>
                  </Pressable>
                );
              })}
            </View>
          )}
        </View>
      </Animated.View>
    </View>
  );
});
