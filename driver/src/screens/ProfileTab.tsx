import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useState } from 'react';
import { Alert, Image, Linking, ScrollView, Text, View } from 'react-native';
import { explain, supabase } from '../lib/supabase';
import { truckPhoto } from '../lib/trucks';
import { BUCKET, DOCUMENTS, removePhotos } from '../lib/photos';
import { scheduleBusyReminder, stopTracking } from '../lib/tracking';
import { BODIES, insuredName, type Driver, type VehicleType } from '../lib/types';
import { Button, Choice, colors, Notice, styles } from '../ui';
import { Verification } from './Verification';

type Stats = { calls: number; agreed: number; free_minutes: number; rating: number | null; ratings: number };
type Day = { day: string; calls: number; agreed: number; income: number };

const PERIODS = [
  { value: '1', label: 'Өнөөдөр' },
  { value: '7', label: '7 хоног' },
  { value: '30', label: '30 хоног' },
];

const WEB = process.env.EXPO_PUBLIC_WEB_URL;

function hours(minutes: number) {
  const h = Math.floor(minutes / 60);
  return h ? `${h} ц ${minutes % 60} мин` : `${minutes} мин`;
}

const money = (n: number) => `${String(n).replace(/\B(?=(\d{3})+$)/g, ' ')} ₮`;

export function ProfileTab({ driver, types, onEdit }: { driver: Driver; types: VehicleType[]; onEdit: () => void }) {
  const [days, setDays] = useState('1');
  const [stats, setStats] = useState<Stats | null>(null);
  const [history, setHistory] = useState<Day[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let current = true;
    Promise.all([
      supabase.rpc('my_stats', { p_days: Number(days) }).single<Stats>(),
      supabase.rpc('my_days', { p_days: 30 }),
    ]).then(([totals, daily]) => {
      if (!current) return;
      const failed = totals.error ?? daily.error;
      setError(failed ? explain(failed) : '');
      if (totals.data) setStats(totals.data);
      if (daily.data) setHistory(daily.data);
    });
    return () => { current = false; };
  }, [days]);

  const signOut = async () => {
    setBusy(true);
    const { error } = await supabase.rpc('set_status', { p_status: 'off' });
    if (error) {
      setBusy(false);
      return setError(explain(error)); // Leaving now would keep the truck on the map.
    }
    await stopTracking();
    await scheduleBusyReminder(false);
    await supabase.auth.signOut({ scope: 'local' });
  };

  const deleteAccount = async () => {
    setBusy(true);
    try {
      await removePhotos(DOCUMENTS, driver.id);
      const { error } = await supabase.rpc('delete_account');
      if (error) throw error;
      await removePhotos(BUCKET, driver.id).catch(console.warn); // The profile photo can be removed only once the profile is gone.
      await stopTracking();
      await scheduleBusyReminder(false);
      await supabase.auth.signOut({ scope: 'local' });
    } catch (e) {
      setError(explain(e as Error));
      setBusy(false);
    }
  };

  const confirmDelete = () =>
    Alert.alert('Бүртгэлээ устгах уу?', 'Профайл, статистик, чатад бичсэн зүйлс бүгд устна. Буцаах боломжгүй.', [
      { text: 'Болих', style: 'cancel' },
      { text: 'Устгах', style: 'destructive', onPress: deleteAccount },
    ]);

  const income = history?.slice(-Number(days)).reduce((sum, d) => sum + d.income, 0);

  const photo = driver.photo_path && supabase.storage.from('truck-photos').getPublicUrl(driver.photo_path).data.publicUrl;
  const type = types.find((t) => t.code === driver.vehicle_type)?.name ?? driver.vehicle_type;
  const body = BODIES.find((b) => b.code === driver.body)?.name;

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
        <Image
          source={photo ? { uri: photo } : truckPhoto(driver.vehicle_type)}
          accessibilityLabel="Машины зураг"
          resizeMode={photo ? 'cover' : 'contain'}
          style={{ width: 92, height: 92, borderRadius: 16, backgroundColor: colors.ground }}
        />
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{driver.name}</Text>
          <Text style={styles.muted}>{[type, driver.vehicle_model].filter(Boolean).join(', ')}</Text>
          <Text style={styles.muted}>{driver.plate}, {driver.phone}</Text>
          {body && <Text style={styles.muted}>{body}</Text>}
          {driver.insured !== null && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              {driver.insured && <Ionicons name="shield-checkmark" size={16} color={colors.free} />}
              <Text style={[styles.muted, driver.insured && { color: colors.free }]}>{insuredName(driver.insured)}</Text>
            </View>
          )}
        </View>
      </View>

      <Verification userId={driver.id} />

      <Choice options={PERIODS} value={days} onChange={setDays} />
      {error !== '' && <Notice>{error}</Notice>}
      <View style={{ gap: 8 }}>
        <View style={[styles.card, { gap: 2, backgroundColor: colors.mint }]}>
          <Text style={styles.muted}>Орлого</Text>
          <Text style={[styles.title, { fontSize: 30, lineHeight: 38, color: colors.free }]}>{income === undefined ? '…' : money(income)}</Text>
          <Text style={styles.muted}>"Тохирсон" дарахдаа бичсэн үнийн нийлбэр.</Text>
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Stat label="Дуудлага" value={stats ? String(stats.calls) : '…'} />
          <Stat label="Тохирсон ажил" value={stats ? String(stats.agreed) : '…'} />
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Stat label="Үнэлгээ" value={!stats ? '…' : stats.rating ? `★ ${Number(stats.rating).toFixed(1)} (${stats.ratings})` : 'Алга'} />
          <Stat label="Сул байсан цаг" value={stats ? hours(stats.free_minutes) : '…'} />
        </View>
      </View>
      {history && <CallsByDay days={history.slice(-7)} />}

      <Button title="Мэдээллээ засах" icon="create" kind="secondary" onPress={onEdit} disabled={busy} />
      {!!WEB && <Button title="Нууцлалын бодлого" icon="shield-checkmark" kind="secondary" onPress={() => Linking.openURL(`${WEB}/nuutslal`)} />}
      <Button title="Гарах" icon="log-out" kind="secondary" onPress={signOut} busy={busy} />
      <Button title="Бүртгэлээ устгах" kind="danger" onPress={confirmDelete} disabled={busy} />
    </ScrollView>
  );
}

const WEEKDAYS = ['Ня', 'Да', 'Мя', 'Лх', 'Пү', 'Ба', 'Бя'];
const BAR_AREA = 96;

function CallsByDay({ days }: { days: Day[] }) {
  const most = Math.max(1, ...days.map((d) => d.calls));
  return (
    <View style={{ gap: 12, padding: 14, borderWidth: 1, borderColor: colors.line, borderRadius: 16 }}>
      <Text style={styles.subtitle}>Сүүлийн 7 хоногийн дуудлага</Text>
      <View style={{ flexDirection: 'row' }}>
        {days.map((d, i) => {
          const name = WEEKDAYS[new Date(`${d.day}T00:00:00Z`).getUTCDay()];
          const today = i === days.length - 1;
          return (
            <View key={d.day} accessible accessibilityLabel={`${name}: ${d.calls} дуудлага, ${d.agreed} тохирсон`} style={{ flex: 1, alignItems: 'center' }}>
              <View style={{ height: BAR_AREA + 22, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'flex-end', borderBottomWidth: 1, borderColor: colors.line }}>
                <Text style={styles.muted}>{d.calls}</Text>
                <View style={{ width: 22, height: (d.calls / most) * BAR_AREA, borderTopLeftRadius: 4, borderTopRightRadius: 4, backgroundColor: colors.blue }} />
              </View>
              <Text style={[styles.muted, { marginTop: 6 }, today && [styles.label, { fontSize: 14 }]]}>{name}</Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={[styles.card, { flex: 1, gap: 2 }]}>
      <Text style={styles.muted}>{label}</Text>
      <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.title, { fontSize: 20 }]}>{value}</Text>
    </View>
  );
}
