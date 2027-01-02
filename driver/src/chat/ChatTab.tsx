import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, AppState, PanResponder, Text, View } from 'react-native';
import { explain, supabase } from '../lib/supabase';
import type { ChatDriver, ChatRoom } from '../lib/types';
import { Button, colors, Notice, styles } from '../ui';
import { CallScreen } from './CallScreen';
import { Drawer } from './Drawer';
import { GroupMembers, NewGroup } from './Groups';
import { People, RoundButton, roomKey, roomName } from './people';
import { Room } from './Room';

const SEEN = 'chat-seen';
const LAST_ROOM = 'chat-room';
const REFRESH_MS = 20_000;

/** The open chat, with the others in a panel on the left. The last one opens by itself, so talking is two taps from anywhere. */
export function ChatTab({ driverId }: { driverId: string }) {
  const [rooms, setRooms] = useState<ChatRoom[] | null>(null);
  const [drivers, setDrivers] = useState<ChatDriver[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [seen, setSeen] = useState<Record<string, number> | null>(null);
  const [error, setError] = useState('');
  const [sheet, setSheet] = useState<'chats' | 'new' | 'members' | 'call' | null>(null);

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

  // A swipe to the right anywhere on the chat opens the panel too.
  const swipe = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, g) => g.dx > 24 && g.dx > 2.5 * Math.abs(g.dy),
      onPanResponderGrant: () => setSheet('chats'),
    }),
  ).current;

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
  const unread = (r: ChatRoom) => r !== room && (r.last_message ?? 0) > (seen[roomKey(r)] ?? 0);
  return (
    <People.Provider value={people}>
      <View style={{ flex: 1 }} {...swipe.panHandlers}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 10, borderBottomWidth: 1, borderColor: colors.line }}>
          <View>
            <RoundButton icon="menu" label={rooms.some(unread) ? 'Чатууд, шинэ мессежтэй' : 'Чатууд'} color={colors.ink} onPress={() => setSheet('chats')} />
            {rooms.some(unread) && <View pointerEvents="none" style={{ position: 'absolute', top: -1, right: -1, width: 16, height: 16, borderRadius: 8, borderWidth: 2, borderColor: colors.white, backgroundColor: '#e5342a' }} />}
          </View>
          <View style={{ flex: 1 }}>
            <Text numberOfLines={1} style={[styles.subtitle, { fontSize: 20 }]}>{room.emoji ?? '🚛'} {roomName(room)}</Text>
            <Text style={styles.muted}>{(room.members ?? drivers).length} жолооч</Text>
          </View>
          {room.id !== null && <RoundButton icon="people" label="Группын гишүүд" onPress={() => setSheet('members')} />}
          <RoundButton icon="call" label="Дуут дуудлага" color={colors.white} background={colors.green} onPress={() => setSheet('call')} />
        </View>
        <Room key={roomKey(room)} room={room} driverId={driverId} onSeen={markSeen} />
      </View>
      {sheet === 'chats' && (
        <Drawer rooms={rooms} open={room} unread={unread} onChoose={(r) => choose(roomKey(r))} onNew={() => setSheet('new')} onClose={() => setSheet(null)} />
      )}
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
