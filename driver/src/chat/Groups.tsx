import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Alert, FlatList, Pressable, Text, TextInput, View } from 'react-native';
import { explain, supabase } from '../lib/supabase';
import type { ChatRoom } from '../lib/types';
import { Button, colors, Field, Notice, styles } from '../ui';
import { Avatar, RoundButton, roomName, Sheet, usePeople } from './people';

const EMOJIS = ['🚚', '📦', '🛣️', '🏗️', '☕', '⛽', '🔧', '🏔️'];

/** A list of drivers to tick, leaving out those in `except`. */
function Picker({ except, picked, onChange }: { except: string[]; picked: string[]; onChange: (ids: string[]) => void }) {
  const [search, setSearch] = useState('');
  const wanted = search.trim().toLowerCase();
  const list = [...usePeople().values()].filter((p) => !except.includes(p.id) && p.name.toLowerCase().includes(wanted));
  return (
    <View style={{ flex: 1, gap: 8 }}>
      <View style={[styles.field, { borderRadius: 24, borderColor: colors.ground, backgroundColor: colors.ground }]}>
        <Ionicons name="search" size={20} color={colors.muted} />
        <TextInput accessibilityLabel="Жолооч хайх" placeholder="Жолооч хайх" placeholderTextColor={colors.muted} value={search} onChangeText={setSearch} style={styles.input} />
      </View>
      <FlatList
        data={list}
        keyExtractor={(p) => p.id}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={<Text style={[styles.muted, { padding: 20, textAlign: 'center' }]}>Жолооч олдсонгүй</Text>}
        renderItem={({ item }) => {
          const on = picked.includes(item.id);
          return (
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              accessibilityLabel={item.name}
              onPress={() => onChange(on ? picked.filter((id) => id !== item.id) : [...picked, item.id])}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60 }}
            >
              <Avatar id={item.id} size={44} />
              <Text numberOfLines={1} style={[styles.label, { flex: 1, fontSize: 17 }]}>{item.name}</Text>
              <Ionicons name={on ? 'checkmark-circle' : 'ellipse-outline'} size={30} color={on ? colors.blue : '#aab3c8'} />
            </Pressable>
          );
        }}
      />
    </View>
  );
}

/** Makes a group, and answers with its id. */
export function NewGroup({ driverId, onClose, onDone }: { driverId: string; onClose: () => void; onDone: (id: number) => Promise<void> }) {
  const [name, setName] = useState('');
  const [emoji, setEmoji] = useState(EMOJIS[0]);
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const create = async () => {
    if (name.trim().length < 2) return setError('Группын нэрээ оруулна уу.');
    if (!picked.length) return setError('Дор хаяж нэг жолооч сонгоно уу.');
    setBusy(true);
    const { data, error } = await supabase.rpc('create_group', { p_name: name.trim(), p_emoji: emoji, p_members: picked });
    if (!error) return onDone(data);
    setBusy(false);
    setError(explain(error));
  };

  return (
    <Sheet tall title="Шинэ групп" onClose={onClose}>
      <Field label="Группын нэр" placeholder="Жишээ нь: Яармагийн баг" value={name} onChangeText={setName} maxLength={40} />
      <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        {EMOJIS.map((e) => (
          <Pressable
            key={e}
            accessibilityRole="radio"
            accessibilityLabel={e}
            accessibilityState={{ checked: e === emoji }}
            hitSlop={4}
            onPress={() => setEmoji(e)}
            style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: e === emoji ? colors.blue : colors.ground, backgroundColor: e === emoji ? '#e4ecff' : colors.ground }}
          >
            <Text style={{ fontSize: 20, lineHeight: 27 }}>{e}</Text>
          </Pressable>
        ))}
      </View>
      <Picker except={[driverId]} picked={picked} onChange={setPicked} />
      {error !== '' && <Notice>{error}</Notice>}
      <Button title={picked.length ? `Үүсгэх (${picked.length} жолооч)` : 'Үүсгэх'} icon="people" busy={busy} onPress={create} />
    </Sheet>
  );
}

/** Who is in the group. Members add others and leave; the owner also removes. */
export function GroupMembers({ room, driverId, onClose, onChanged }: { room: ChatRoom; driverId: string; onClose: () => void; onChanged: () => Promise<void> }) {
  const people = usePeople();
  const [adding, setAdding] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const members = room.members ?? [];
  const owner = room.owner_id === driverId;

  const change = async (call: PromiseLike<{ error: { message: string } | null }>) => {
    setBusy(true);
    const { error } = await call;
    setError(error ? explain(error) : '');
    if (!error) await onChanged();
    setBusy(false);
    return !error;
  };
  const add = async () => {
    if (!(await change(supabase.rpc('add_to_group', { p_group: room.id, p_members: picked })))) return;
    setPicked([]);
    setAdding(false);
  };
  const remove = (id: string) =>
    Alert.alert(`${people.get(id)?.name ?? 'Жолооч'}-г хасах уу?`, 'Группын мессежийг цаашид харахгүй.', [
      { text: 'Болих', style: 'cancel' },
      { text: 'Хасах', style: 'destructive', onPress: () => change(supabase.rpc('leave_group', { p_group: room.id, p_driver: id })) },
    ]);
  const leave = () =>
    Alert.alert('Группээс гарах уу?', 'Дахин орохын тулд гишүүдийн нэг таныг нэмэх хэрэгтэй.', [
      { text: 'Болих', style: 'cancel' },
      { text: 'Гарах', style: 'destructive', onPress: async () => { if (await change(supabase.rpc('leave_group', { p_group: room.id }))) onClose(); } },
    ]);

  if (adding) {
    return (
      <Sheet tall title="Жолооч нэмэх" onClose={() => setAdding(false)}>
        <Text style={styles.muted}>Шинэ гишүүн группын өмнөх мессежийг бас харна.</Text>
        <Picker except={members} picked={picked} onChange={setPicked} />
        {error !== '' && <Notice>{error}</Notice>}
        <Button title={picked.length ? `Нэмэх (${picked.length})` : 'Нэмэх'} icon="person-add" busy={busy} disabled={!picked.length} onPress={add} />
      </Sheet>
    );
  }
  return (
    <Sheet title={`${room.emoji} ${roomName(room)}`} onClose={onClose}>
      <FlatList
        style={{ flexShrink: 1 }}
        data={members}
        keyExtractor={(id) => id}
        renderItem={({ item: id }) => (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60 }}>
            <Avatar id={id} size={44} />
            <View style={{ flex: 1 }}>
              <Text numberOfLines={1} style={[styles.label, { fontSize: 17 }]}>{people.get(id)?.name ?? 'Жолооч'}{id === driverId && ' (та)'}</Text>
              {id === room.owner_id && <Text style={styles.muted}>Группын эзэн</Text>}
            </View>
            {owner && id !== driverId && <RoundButton icon="person-remove" label={`${people.get(id)?.name ?? 'Жолооч'} хасах`} color={colors.red} background={colors.white} onPress={() => remove(id)} />}
          </View>
        )}
      />
      {error !== '' && <Notice>{error}</Notice>}
      <Button title="Жолооч нэмэх" icon="person-add" disabled={busy} onPress={() => setAdding(true)} />
      <Button kind="danger" title="Группээс гарах" icon="exit" disabled={busy} onPress={leave} />
    </Sheet>
  );
}
