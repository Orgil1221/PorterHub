import { Text, View } from 'react-native';
import { supabase } from '../lib/supabase';
import type { Driver } from '../lib/types';
import { Button, styles } from '../ui';

const TEXT = {
  pending: ['Бүртгэлийг шалгаж байна', 'Зөвшөөрөгдсөний дараа "Сул" болж дуудлага авах боломжтой.'],
  rejected: ['Бүртгэл зөвшөөрөгдсөнгүй', 'Нэр, улсын дугаар, зургаа шалгаж засаад дахин илгээнэ үү.'],
  blocked: ['Бүртгэл хаагдсан', 'Энэ дугаараар TeeverHub ашиглах боломжгүй болсон.'],
};

type Props = { approval: Exclude<Driver['approval'], 'approved'>; onRefresh: () => void; onEdit: () => void };

export function WaitingScreen({ approval, onRefresh, onEdit }: Props) {
  const [title, text] = TEXT[approval];
  return (
    <View style={[styles.content, { flex: 1, justifyContent: 'center' }]}>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.text}>{text}</Text>
      {approval === 'pending' && <Button title="Дахин шалгах" onPress={onRefresh} />}
      {approval !== 'blocked' && <Button title="Мэдээллээ засах" kind="secondary" onPress={onEdit} />}
      <Button title="Гарах" kind="secondary" onPress={() => supabase.auth.signOut({ scope: 'local' })} />
    </View>
  );
}
