import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { supabase } from '../lib/supabase';
import type { Driver } from '../lib/types';
import { Button, colors, Notice, styles } from '../ui';
import { Verification } from './Verification';

const TEXT = {
  pending: ['Бүртгэлийг шалгаж байна', 'Зөвшөөрөгдсөний дараа "Сул" болж дуудлага авах боломжтой.'],
  rejected: ['Бүртгэл зөвшөөрөгдсөнгүй', 'Нэр, улсын дугаар, зургаа шалгаж засаад дахин илгээнэ үү.'],
  blocked: ['Бүртгэл хаагдсан', 'Энэ дугаараар TeeverHub ашиглах боломжгүй болсон.'],
};
const LOOK = {
  pending: { icon: 'time', color: colors.busy, ground: colors.cream },
  rejected: { icon: 'alert-circle', color: colors.red, ground: '#fbeae9' },
  blocked: { icon: 'lock-closed', color: colors.red, ground: '#fbeae9' },
} as const;

type Props = { userId: string; approval: Exclude<Driver['approval'], 'approved'>; note: string | null; onRefresh: () => void; onEdit: () => void };

export function WaitingScreen({ userId, approval, note, onRefresh, onEdit }: Props) {
  // The app moves on by itself once the admin approves.
  useEffect(() => {
    if (approval !== 'pending') return;
    const timer = setInterval(onRefresh, 20_000);
    return () => clearInterval(timer);
  }, [approval, onRefresh]);

  const [title, text] = TEXT[approval];
  const look = LOOK[approval];
  return (
    <ScrollView contentContainerStyle={[styles.content, { flexGrow: 1, justifyContent: 'center' }]}>
      <View style={{ alignSelf: 'center', width: 88, height: 88, borderRadius: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: look.ground }}>
        <Ionicons name={look.icon} size={44} color={look.color} />
      </View>
      <Text style={[styles.title, { textAlign: 'center' }]}>{title}</Text>
      <Text style={[styles.text, { textAlign: 'center' }]}>{text}</Text>
      {note && <Notice>Шалтгаан: {note}</Notice>}
      {approval === 'pending' && <Verification userId={userId} />}
      {approval === 'pending' && <Button title="Дахин шалгах" onPress={onRefresh} />}
      {approval !== 'blocked' && <Button title="Мэдээллээ засах" kind="secondary" onPress={onEdit} />}
      <Button title="Гарах" kind="secondary" onPress={() => supabase.auth.signOut({ scope: 'local' })} />
    </ScrollView>
  );
}
