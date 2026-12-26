import { useEffect } from 'react';
import { Text, View } from 'react-native';
import { supabase } from '../lib/supabase';
import type { Driver } from '../lib/types';
import { Button, Notice, styles } from '../ui';

const TEXT = {
  pending: ['Бүртгэлийг шалгаж байна', 'Зөвшөөрөгдсөний дараа "Сул" болж дуудлага авах боломжтой.'],
  rejected: ['Бүртгэл зөвшөөрөгдсөнгүй', 'Нэр, улсын дугаар, зургаа шалгаж засаад дахин илгээнэ үү.'],
  blocked: ['Бүртгэл хаагдсан', 'Энэ дугаараар TeeverHub ашиглах боломжгүй болсон.'],
};

type Props = { approval: Exclude<Driver['approval'], 'approved'>; note: string | null; onRefresh: () => void; onEdit: () => void };

export function WaitingScreen({ approval, note, onRefresh, onEdit }: Props) {
  // The app moves on by itself once the admin approves.
  useEffect(() => {
    if (approval !== 'pending') return;
    const timer = setInterval(onRefresh, 20_000);
    return () => clearInterval(timer);
  }, [approval, onRefresh]);

  const [title, text] = TEXT[approval];
  return (
    <View style={[styles.content, { flex: 1, justifyContent: 'center' }]}>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.text}>{text}</Text>
      {note && <Notice>Шалтгаан: {note}</Notice>}
      {approval === 'pending' && <Button title="Дахин шалгах" onPress={onRefresh} />}
      {approval !== 'blocked' && <Button title="Мэдээллээ засах" kind="secondary" onPress={onEdit} />}
      <Button title="Гарах" kind="secondary" onPress={() => supabase.auth.signOut({ scope: 'local' })} />
    </View>
  );
}
