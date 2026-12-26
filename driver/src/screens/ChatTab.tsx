import { useCallback, useEffect, useState } from 'react';
import { AppState, FlatList, KeyboardAvoidingView, Text, TextInput, View } from 'react-native';
import { explain, supabase } from '../lib/supabase';
import type { Message } from '../lib/types';
import { Button, colors, Notice, styles } from '../ui';

const COLUMNS = 'id, driver_id, author_name, body, created_at';

/** Newest first, without duplicates: a message can arrive both live and from a reload. */
const merge = (a: Message[], b: Message[]) =>
  [...new Map([...a, ...b].map((m) => [m.id, m])).values()].sort((x, y) => y.id - x.id);

function when(iso: string) {
  const d = new Date(iso);
  const clock = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return d.toDateString() === new Date().toDateString() ? clock : `${d.getMonth() + 1}/${d.getDate()} ${clock}`;
}

export function ChatTab({ driverId }: { driverId: string }) {
  const [messages, setMessages] = useState<Message[] | null>(null);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('messages').select(COLUMNS).order('id', { ascending: false }).limit(100);
    if (error) return setError(explain(error));
    setError('');
    setMessages((old) => merge(old ?? [], data));
  }, []);

  useEffect(() => {
    load();
    const channel = supabase
      .channel('drivers-chat')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, ({ new: row }) =>
        setMessages((old) => merge(old ?? [], [row as Message])),
      )
      // Also runs after a dropped connection comes back, to fetch what was missed.
      .subscribe((status) => { if (status === 'SUBSCRIBED') load(); });
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') load();
    });
    // Live delivery can stall quietly on a weak mobile connection, so look again now and then.
    const timer = setInterval(load, 20_000);
    return () => {
      clearInterval(timer);
      sub.remove();
      supabase.removeChannel(channel);
    };
  }, [load]);

  const send = async () => {
    const body = draft.trim();
    if (!body) return;
    setSending(true);
    const { data, error } = await supabase.from('messages').insert({ driver_id: driverId, body }).select(COLUMNS).single();
    setSending(false);
    if (error) return setError(explain(error));
    setError('');
    setDraft('');
    setMessages((old) => merge(old ?? [], [data]));
  };

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
      <FlatList
        inverted
        data={messages ?? []}
        keyExtractor={(m) => String(m.id)}
        contentContainerStyle={{ padding: 16, gap: 10 }}
        renderItem={({ item }) => {
          const mine = item.driver_id === driverId;
          return (
            <View
              style={{
                maxWidth: '82%', alignSelf: mine ? 'flex-end' : 'flex-start', borderRadius: 14, paddingHorizontal: 14, paddingVertical: 9,
                backgroundColor: mine ? colors.blue : colors.ground,
              }}
            >
              {!mine && <Text style={styles.label}>{item.author_name}</Text>}
              <Text style={[styles.text, mine && { color: colors.white }]}>{item.body}</Text>
              <Text style={{ fontSize: 12, color: mine ? '#d5e0fb' : colors.muted, textAlign: 'right' }}>{when(item.created_at)}</Text>
            </View>
          );
        }}
      />
      {messages?.length === 0 && <Text style={[styles.muted, { textAlign: 'center', padding: 20 }]}>Одоогоор мессеж алга. Эхлээд та бичээрэй.</Text>}
      <View style={{ padding: 12, gap: 8, borderTopWidth: 1, borderColor: colors.line }}>
        {error !== '' && <Notice>{error}</Notice>}
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
          <TextInput
            accessibilityLabel="Мессеж"
            placeholder="Бүх жолоочид бичих"
            placeholderTextColor={colors.muted}
            value={draft}
            onChangeText={setDraft}
            maxLength={500}
            multiline
            style={[styles.input, { flex: 1, maxHeight: 120 }]}
          />
          <Button title="Илгээх" onPress={send} busy={sending} disabled={!draft.trim()} />
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}
