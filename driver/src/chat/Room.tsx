import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, AppState, FlatList, KeyboardAvoidingView, Pressable, Text, View } from 'react-native';
import { DEMO } from '../lib/demo';
import { explain, supabase } from '../lib/supabase';
import type { ChatRoom, Message } from '../lib/types';
import { discardVoice, uploadVoice } from '../lib/voice';
import { Button, colors, styles } from '../ui';
import { Bubble } from './Bubble';
import { Composer } from './Composer';
import { roomKey, Sheet } from './people';
import type { Recording } from './Recorder';
import { usePlayer } from './usePlayer';

const HIDDEN = 'hidden-drivers';
const COLUMNS = 'id, driver_id, author_name, body, created_at, group_id, audio_path, audio_seconds, audio_levels, message_reactions(driver_id, emoji)';
const REACTIONS = ['👍', '😂', '❤️', '🔥', '🙏', '😮']; // the database accepts only these
const ROW_BREAK_MS = 5 * 60_000;
// Live delivery can stall quietly on a weak mobile connection, so look again now and then. The demo has no live delivery.
const REFRESH_MS = DEMO ? 3000 : 20_000;

/** Newest first, without duplicates: a message can arrive both live and from a reload. */
const merge = (a: Message[], b: Message[]) =>
  [...new Map([...a, ...b].map((m) => [m.id, m])).values()].sort((x, y) => y.id - x.id);

const sameDay = (a: string, b: string) => new Date(a).toDateString() === new Date(b).toDateString();
function dayName(iso: string) {
  const now = Date.now();
  if (sameDay(iso, new Date(now).toISOString())) return 'Өнөөдөр';
  if (sameDay(iso, new Date(now - 86_400_000).toISOString())) return 'Өчигдөр';
  const d = new Date(iso);
  return `${d.getMonth() + 1}-р сарын ${d.getDate()}`;
}

/** One chat: of all drivers, or of a group. Mounted anew for each. */
export function Room({ room, driverId, onSeen }: { room: ChatRoom; driverId: string; onSeen: (room: ChatRoom, newest: number) => void }) {
  const [messages, setMessages] = useState<Message[] | null>(null);
  const [error, setError] = useState('');
  const [hidden, setHidden] = useState<string[]>([]);
  const [chosen, setChosen] = useState<Message | null>(null);
  const group = room.id;

  useEffect(() => {
    AsyncStorage.getItem(HIDDEN).then((saved) => saved && setHidden(JSON.parse(saved)));
  }, []);

  const load = useCallback(async () => {
    const all = supabase.from('messages').select(COLUMNS).order('id', { ascending: false }).limit(100);
    const { data, error } = await (group === null ? all.is('group_id', null) : all.eq('group_id', group));
    if (error) return setError(explain(error));
    // Anything older that is missing from the answer was removed by the admin.
    setMessages((old) => merge((old ?? []).filter((m) => m.id > (data[0]?.id ?? 0)), data));
  }, [group]);

  useEffect(() => {
    load();
    let soon: ReturnType<typeof setTimeout> | undefined;
    const channel = supabase
      .channel(`chat-${group ?? 'all'}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, ({ new: row }) => {
        if (row.group_id === group) setMessages((old) => (old?.some((m) => m.id === row.id) ? old : merge(old ?? [], [{ ...row, message_reactions: [] } as unknown as Message])));
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'message_reactions' }, () => {
        clearTimeout(soon);
        soon = setTimeout(load, 300);
      })
      // Also runs after a dropped connection comes back, to fetch what was missed.
      .subscribe((status) => { if (status === 'SUBSCRIBED') load(); });
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') load();
    });
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') load();
    }, REFRESH_MS);
    return () => {
      clearTimeout(soon);
      clearInterval(timer);
      sub.remove();
      supabase.removeChannel(channel);
    };
  }, [load, group]);

  const newest = messages?.[0]?.id ?? 0;
  useEffect(() => {
    if (newest) onSeen(room, newest);
  }, [newest, roomKey(room)]);

  const shown = useMemo(() => (messages ?? []).filter((m) => !hidden.includes(m.driver_id)), [messages, hidden]);

  // Voice messages that follow one another play on by themselves, so the driver taps once.
  const { state: sound, toggle, stop } = usePlayer(
    (after) => {
      const following = shown[shown.findIndex((m) => m.id === after.id) - 1];
      return following?.audio_path && following.driver_id !== driverId ? following : undefined;
    },
    () => setError('Дуут мессежийг тоглуулж чадсангүй. Интернэтээ шалгана уу.'),
  );

  const hide = (ids: string[]) => {
    setHidden(ids);
    AsyncStorage.setItem(HIDDEN, JSON.stringify(ids));
  };

  const report = async (message: Message) => {
    setChosen(null);
    const { error } = await supabase.rpc('report_message', { p_message: message.id });
    if (error) setError(explain(error));
    else Alert.alert('Гомдлыг хүлээн авлаа', 'Админ мессежийг шалгана.');
  };

  const react = useCallback(async (message: Message, emoji: string) => {
    setChosen(null);
    const on = message.message_reactions.some((r) => r.driver_id === driverId && r.emoji === emoji);
    const others = message.message_reactions.filter((r) => r.driver_id !== driverId || r.emoji !== emoji);
    const next = { ...message, message_reactions: on ? others : [...others, { driver_id: driverId, emoji }] };
    setMessages((old) => merge(old ?? [], [next]));
    const table = supabase.from('message_reactions');
    const mine = { message_id: message.id, driver_id: driverId, emoji };
    const { error } = on ? await table.delete().match(mine) : await table.insert(mine);
    if (error && error.code !== '23505') setError(explain(error)); // 23505: it was there already
    load();
  }, [driverId, load]);

  const send = async (content: Partial<Message>) => {
    const { data, error } = await supabase
      .from('messages')
      .insert({ driver_id: driverId, body: '', ...(group !== null && { group_id: group }), ...content })
      .select(COLUMNS)
      .single();
    if (error) {
      setError(explain(error));
      return false;
    }
    setError('');
    setMessages((old) => merge(old ?? [], [data]));
    return true;
  };

  const sendVoice = async ({ uri, seconds, levels }: Recording) => {
    const path = await uploadVoice(driverId, uri);
    const sent = await send({ audio_path: path, audio_seconds: seconds, audio_levels: levels });
    if (!sent) discardVoice(path).catch(() => {});
    return sent;
  };

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: colors.ground }}>
      <View style={{ flex: 1 }}>
        {messages === null && !error && <ActivityIndicator style={{ flex: 1 }} size="large" color={colors.blue} />}
        {messages !== null && shown.length === 0 && (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 6, padding: 24 }}>
            <Text style={{ fontSize: 52, lineHeight: 64 }}>👋</Text>
            <Text style={styles.subtitle}>Эхний мессежийг та илгээгээрэй</Text>
          </View>
        )}
        {shown.length > 0 && (
          <FlatList
            inverted
            data={shown}
            extraData={sound}
            keyExtractor={(m) => String(m.id)}
            contentContainerStyle={{ paddingHorizontal: 12, paddingVertical: 12 }}
            renderItem={({ item, index }) => {
              const [after, before] = [shown[index - 1], shown[index + 1]];
              const joins = (a?: Message, b?: Message) =>
                !!a && !!b && a.driver_id === b.driver_id && sameDay(a.created_at, b.created_at) && Math.abs(Date.parse(b.created_at) - Date.parse(a.created_at)) < ROW_BREAK_MS;
              return (
                <Bubble
                  message={item}
                  me={driverId}
                  first={!joins(before, item)}
                  last={!joins(item, after)}
                  day={before && sameDay(before.created_at, item.created_at) ? null : dayName(item.created_at)}
                  sound={sound?.id === item.id ? sound : null}
                  onPlay={toggle}
                  onOptions={setChosen}
                  onReact={react}
                />
              );
            }}
          />
        )}
        {hidden.length > 0 && (
          <Text accessibilityRole="button" onPress={() => hide([])} style={[styles.muted, { padding: 10, textAlign: 'center', textDecorationLine: 'underline' }]}>
            {hidden.length} жолоочийг нуусан. Буцааж харуулах
          </Text>
        )}
      </View>
      <Composer error={error} setError={setError} onText={(body) => send({ body })} onVoice={sendVoice} onRecord={stop} />
      {chosen && (
        <Sheet title={chosen.driver_id === driverId ? 'Таны мессеж' : chosen.author_name} onClose={() => setChosen(null)}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            {REACTIONS.map((emoji) => (
              <Pressable key={emoji} accessibilityRole="button" accessibilityLabel={emoji} onPress={() => react(chosen, emoji)} style={({ pressed }) => [{ width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.ground }, pressed && { transform: [{ scale: 1.25 }] }]}>
                <Text style={{ fontSize: 28, lineHeight: 36 }}>{emoji}</Text>
              </Pressable>
            ))}
          </View>
          {chosen.driver_id !== driverId && (
            <>
              <Button kind="secondary" icon="eye-off" title="Энэ хүнийг нуух" onPress={() => { hide([...hidden, chosen.driver_id]); setChosen(null); }} />
              <Button kind="danger" icon="flag" title="Гомдол гаргах" onPress={() => report(chosen)} />
            </>
          )}
        </Sheet>
      )}
    </KeyboardAvoidingView>
  );
}
