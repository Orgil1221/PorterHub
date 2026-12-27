import { useState } from 'react';
import { Alert, FlatList, Linking, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { explain, supabase } from '../lib/supabase';
import type { Ad, VehicleType } from '../lib/types';
import { Button, colors, Notice, styles } from '../ui';

const CAPITAL = 'Улаанбаатар';
const WEEKDAYS = ['Ням', 'Даваа', 'Мягмар', 'Лхагва', 'Пүрэв', 'Баасан', 'Бямба'];

function dayText(day: string) {
  const date = new Date(`${day}T00:00:00Z`);
  return `${date.getUTCMonth() + 1}-р сарын ${date.getUTCDate()}, ${WEEKDAYS[date.getUTCDay()]}`;
}
const priceText = (price: number | null) => (price ? `${String(price).replace(/\B(?=(\d{3})+$)/g, ' ')} ₮` : 'Үнэ тохирно');
const showPhone = (phone: string) => phone.replace(/^\+976(\d{4})(\d{4})$/, '$1-$2');
/** The provinces an ad touches: what a driver looks for. */
const provinces = (ad: Ad) => [ad.from_place, ad.to_place].filter((p) => p !== CAPITAL);

type Props = { ads: Ad[] | null; types: VehicleType[]; error: string; reload: () => Promise<void> };

/** Cargo waiting for a truck to or from the countryside, soonest first. */
export function AdsTab({ ads, types, error, reload }: Props) {
  const [province, setProvince] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [calling, setCalling] = useState<number | null>(null);
  const [failed, setFailed] = useState('');

  const places = [...new Set((ads ?? []).flatMap(provinces))].sort((a, b) => a.localeCompare(b, 'mn'));
  const chosen = province && places.includes(province) ? province : null; // its last ad may have closed
  const shown = (ads ?? []).filter((a) => !chosen || provinces(a).includes(chosen));
  const typeName = (code: string | null) => (code ? (types.find((t) => t.code === code)?.name ?? code) : 'Машин хамаагүй');

  const call = async (ad: Ad) => {
    setCalling(ad.id);
    setFailed('');
    const { data, error } = await supabase.rpc('call_ad', { p_ad: ad.id });
    setCalling(null);
    if (error) setFailed(explain(error));
    else Linking.openURL(`tel:${data}`).catch(() => {}); // the number also appears on the card
    await reload();
  };

  const report = (ad: Ad) =>
    Alert.alert('Зарын талаар гомдол гаргах уу?', 'Худал эсвэл зохисгүй зарыг админ шалгаж буулгана.', [
      { text: 'Болих', style: 'cancel' },
      {
        text: 'Гомдол гаргах',
        onPress: async () => {
          const { error } = await supabase.rpc('report_ad', { p_ad: ad.id });
          if (error) setFailed(explain(error));
          else Alert.alert('Гомдлыг хүлээн авлаа', 'Админ зарыг шалгана.');
        },
      },
    ]);

  const refresh = async () => {
    setRefreshing(true);
    await reload();
    setRefreshing(false);
  };

  return (
    <View style={{ flex: 1 }}>
      <View style={{ paddingTop: 10, borderBottomWidth: 1, borderColor: colors.line }}>
        <Text style={[styles.title, { paddingHorizontal: 16 }]}>Орон нутгийн ачаа</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingVertical: 10 }}>
          {[null, ...places].map((p) => (
            <Pressable
              key={p ?? 'all'}
              accessibilityRole="button"
              accessibilityState={{ selected: p === chosen }}
              onPress={() => setProvince(p)}
              style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 15, borderRadius: 12, backgroundColor: p === chosen ? colors.ink : colors.ground }}
            >
              <Text style={[styles.label, p === chosen && { color: colors.white }]}>{p ?? 'Бүгд'}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>
      <FlatList
        data={shown}
        keyExtractor={(a) => String(a.id)}
        contentContainerStyle={{ padding: 16, gap: 12 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
        ListHeaderComponent={failed || error ? <Notice>{failed || error}</Notice> : undefined}
        ListEmptyComponent={error ? undefined : <Text style={styles.muted}>{ads ? 'Одоогоор зар алга. Шинэ зар орвол энд гарна.' : 'Ачаалж байна…'}</Text>}
        renderItem={({ item: ad }) => (
          <View style={{ gap: 6, padding: 14, borderWidth: 1, borderColor: colors.line, borderRadius: 16 }}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: 12 }}>
              <Text style={[styles.label, { color: colors.blue }]}>{dayText(ad.load_date)}</Text>
              <Text style={styles.label}>{priceText(ad.price)}</Text>
            </View>
            <Text style={styles.subtitle}>{ad.from_place} → {ad.to_place}</Text>
            {!!(ad.from_detail || ad.to_detail) && <Text style={styles.muted}>{[ad.from_detail, ad.to_detail].filter(Boolean).join(' → ')}</Text>}
            <Text style={styles.text}>{ad.cargo}</Text>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
              <Text style={[styles.muted, { flexShrink: 1 }]}>{ad.name}, {typeName(ad.vehicle_type).toLowerCase()}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Гомдол гаргах" hitSlop={14} onPress={() => report(ad)}>
                <Text style={styles.label}>⋯</Text>
              </Pressable>
            </View>
            <Button title={ad.phone ? `Дахин залгах: ${showPhone(ad.phone)}` : 'Залгах'} icon="call" kind={ad.phone ? 'secondary' : 'primary'} onPress={() => call(ad)} busy={calling === ad.id} />
          </View>
        )}
      />
    </View>
  );
}
