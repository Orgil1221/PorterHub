import Ionicons from '@expo/vector-icons/Ionicons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, AppState, Pressable, ScrollView, Text, View } from 'react-native';
import { explain, supabase } from '../lib/supabase';
import type { ChatDriver, ChatRoom } from '../lib/types';
import { Button, colors, Notice, styles } from '../ui';
import { CallScreen } from './CallScreen';
import { GroupMembers, NewGroup } from './Groups';
import { People, RoundButton, roomKey, roomName } from './people';
import { Room } from './Room';

const SEEN = 'chat-seen';
const LAST_ROOM = 'chat-room';
const REFRESH_MS = 20_000;

function RoomButton({ emoji, label, on, unread, onPress }: { emoji: string; label: string; on?: boolean; unread?: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={unread ? `${label}, шинэ мессежтэй` : label}
      accessibilityState={{ selected: on }}
      onPress={onPress}
      style={({ pressed }) => [{ width: 84, paddingHorizontal: 4, alignItems: 'center', gap: 3 }, pressed && styles.pressed]}
    >
      <View style={{ width: 56, height: 56, borderRadius: on ? 18 : 28, alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: on ? colors.blue : colors.ground, backgroundColor: on ? '#e4ecff' : colors.ground }}>
        {emoji === '+' ? <Ionicons name="add" size={30} color={colors.blue} /> : <Text style={{ fontSize: 26, lineHeight: 34 }}>{emoji}</Text>}
        {unread && <View style={{ position: 'absolute', top: -2, right: -2, width: 16, height: 16, borderRadius: 8, borderWidth: 2, borderColor: colors.white, backgroundColor: '#e5342a' }} />}
      </View>
      <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={[styles.label, { fontSize: 12, color: on ? colors.blue : colors.muted }]}>{label}</Text>
    </Pressable>
  );
}

/** All chats along the top, the open one below: the last one opens by itself, so talking is two taps from anywhere. */
export function ChatTab({ driverId }: { driverId: string }) {
  const [rooms, setRooms] = useState<ChatRoom[] | null>(null);
  const [drivers, setDrivers] = useState<ChatDriver[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [seen, setSeen] = useState<Record<string, number> | null>(null);
  const [error, setError] = useState('');
  const [sheet, setSheet] = useState<'new' | 'members' | 'call' | null>(null);

  const load = useCallback(async () => {
    const [list, people] = await Promise.all([supabase.rpc('chat_rooms'), supabase.rpc('chat_drivers')]);
    const failed = list.error ?? people.error;
    setError(failed ? explain(failed) : '');
    if (list.data) setRooms(list.data);
    if (people.data) setDrivers(people.data);
  }, []);

  useEffect(() => {
    AsyncStorage.multiGet([SEEN, LAST_ROOM]).then(([[, saved], [, room]]) => {
      setSeen(JSON.parse(saved ?? '{}'));
      setOpen(room ?? 'all');
    });
    load();
    const channel = supabase
      .channel('chat-rooms')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, ({ new: row }) =>
        setRooms((old) => old?.map((r) => (r.id === row.group_id ? { ...r, last_message: row.id } : r)) ?? old),
      )
      .subscribe();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') load();
    });
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') load();
    }, REFRESH_MS);
    return () => {
      clearInterval(timer);
      sub.remove();
      supabase.removeChannel(channel);
    };
  }, [load]);

  const choose = (key: string) => {
    setOpen(key);
    AsyncStorage.setItem(LAST_ROOM, key);
  };
  const markSeen = useCallback((room: ChatRoom, newest: number) => {
    setSeen((old) => {
      if ((old?.[roomKey(room)] ?? 0) >= newest) return old;
      const next = { ...old, [roomKey(room)]: newest };
      AsyncStorage.setItem(SEEN, JSON.stringify(next));
      return next;
    });
  }, []);

  const people = useMemo(() => new Map(drivers.map((d) => [d.id, d])), [drivers]);

  if (!rooms?.length || open === null || seen === null) {
    return error ? (
      <View style={styles.content}>
        <Notice>{error}</Notice>
        <Button title="Дахин оролдох" onPress={load} />
      </View>
    ) : <ActivityIndicator style={{ flex: 1 }} size="large" color={colors.blue} />;
  }

  // A group the driver is no longer in falls back to the chat of everyone.
  const room = rooms.find((r) => roomKey(r) === open) ?? rooms[0];
  return (
    <People.Provider value={people}>
      <View style={{ flex: 1 }}>
        <View style={{ paddingTop: 10 }}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 8 }}>
            {rooms.map((r) => (
              <RoomButton
                key={roomKey(r)}
                emoji={r.emoji ?? '🚛'}
                label={roomName(r)}
                on={r === room}
                unread={r !== room && (r.last_message ?? 0) > (seen[roomKey(r)] ?? 0)}
                onPress={() => choose(roomKey(r))}
              />
            ))}
            <RoomButton emoji="+" label="Групп" onPress={() => setSheet('new')} />
          </ScrollView>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 8, borderBottomWidth: 1, borderColor: colors.line }}>
          <View style={{ flex: 1 }}>
            <Text numberOfLines={1} style={[styles.subtitle, { fontSize: 20 }]}>{roomName(room)}</Text>
            <Text style={styles.muted}>{(room.members ?? drivers).length} жолооч</Text>
          </View>
          {room.id !== null && <RoundButton icon="people" label="Группын гишүүд" onPress={() => setSheet('members')} />}
          <RoundButton icon="call" label="Дуут дуудлага" color={colors.white} background={colors.green} onPress={() => setSheet('call')} />
        </View>
        <Room key={roomKey(room)} room={room} driverId={driverId} onSeen={markSeen} />
      </View>
      {sheet === 'new' && (
        <NewGroup
          driverId={driverId}
          onClose={() => setSheet(null)}
          onDone={async (id) => {
            await load();
            choose(String(id));
            setSheet(null);
          }}
        />
      )}
      {sheet === 'members' && room.id !== null && <GroupMembers room={room} driverId={driverId} onClose={() => setSheet(null)} onChanged={load} />}
      {sheet === 'call' && <CallScreen room={room} driverId={driverId} onClose={() => setSheet(null)} />}
    </People.Provider>
  );
}
