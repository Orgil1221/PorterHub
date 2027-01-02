import Ionicons from '@expo/vector-icons/Ionicons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { useCallback, useEffect, useState } from 'react';
import { AppState, BackHandler, Pressable, Text, View } from 'react-native';
import { explain, supabase } from '../lib/supabase';
import { SEEN_AD, SKIP_ACTION } from '../lib/tracking';
import type { Ad, Driver, VehicleType } from '../lib/types';
import { colors, styles } from '../ui';
import { AdsTab } from './AdsTab';
import { ChatTab } from './ChatTab';
import { MapTab } from './MapTab';
import { ProfileTab } from './ProfileTab';

const TABS = [
  { key: 'map', label: 'Газрын зураг', icon: 'map' },
  { key: 'ads', label: 'Зар', icon: 'megaphone' },
  { key: 'chat', label: 'Чат', icon: 'chatbubbles' },
  { key: 'profile', label: 'Профайл', icon: 'person' },
] as const;

const ADS_REFRESH_MS = 60_000;

type Props = { driver: Driver; types: VehicleType[]; reload: () => Promise<void>; onEdit: () => void };

export function MainScreen({ driver, types, reload, onEdit }: Props) {
  const [tab, setTab] = useState<(typeof TABS)[number]['key']>('map');
  const [ads, setAds] = useState<Ad[] | null>(null);
  const [adsError, setAdsError] = useState('');
  const [seenAd, setSeenAd] = useState<number | null>(null); // null until read from the phone

  useEffect(() => {
    AsyncStorage.getItem(SEEN_AD).then((saved) => setSeenAd(Number(saved ?? 0)));
  }, []);

  const loadAds = useCallback(async () => {
    const { data, error } = await supabase.rpc('open_ads');
    setAdsError(error ? explain(error) : '');
    if (data) setAds(data);
  }, []);
  useEffect(() => {
    loadAds();
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') loadAds();
    }, ADS_REFRESH_MS);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') loadAds();
    });
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [loadAds]);

  const newAds = seenAd === null ? 0 : (ads ?? []).filter((a) => a.id > seenAd).length;
  useEffect(() => {
    if (tab !== 'ads' || !newAds || !ads) return;
    const newest = Math.max(...ads.map((a) => a.id));
    setSeenAd(newest);
    AsyncStorage.setItem(SEEN_AD, String(newest));
  }, [tab, newAds, ads]);

  useEffect(() => {
    if (tab === 'map') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setTab('map');
      return true;
    });
    return () => sub.remove();
  }, [tab]);

  // Orders and calls are answered on the map tab; cargo ads have their own.
  const [asked, setAsked] = useState<{ order: number } | null>(null); // a new object each time, so the same order can be asked for twice
  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener(({ actionIdentifier, notification }) => {
      if (actionIdentifier === SKIP_ACTION) return;
      const { ads, order } = notification.request.content.data ?? {};
      if (typeof order === 'number') setAsked({ order });
      setTab(ads ? 'ads' : 'map');
    });
    return () => sub.remove();
  }, []);

  return (
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1 }}>
        {tab === 'map' && <MapTab driver={driver} types={types} reload={reload} asked={asked} />}
        {tab === 'ads' && <AdsTab ads={ads} types={types} error={adsError} reload={loadAds} />}
        {tab === 'chat' && <ChatTab driverId={driver.id} />}
        {tab === 'profile' && <ProfileTab driver={driver} types={types} onEdit={onEdit} />}
      </View>
      <View accessibilityRole="tablist" style={{ flexDirection: 'row', paddingHorizontal: 8, borderTopWidth: 1, borderColor: colors.line, backgroundColor: colors.white }}>
        {TABS.map((t) => (
          <Pressable
            key={t.key}
            accessibilityRole="tab"
            accessibilityLabel={t.key === 'ads' && newAds ? `${t.label}, ${newAds} шинэ` : t.label}
            accessibilityState={{ selected: tab === t.key }}
            onPress={() => setTab(t.key)}
            // As wide as its label needs, plus an equal share of the rest: in equal quarters the longest label broke into two lines.
            style={{ flexGrow: 1, flexShrink: 1, minHeight: 64, gap: 3, alignItems: 'center', justifyContent: 'center' }}
          >
            <View style={{ paddingHorizontal: 18, paddingVertical: 3, borderRadius: 14, backgroundColor: tab === t.key ? colors.ground : colors.white }}>
              <Ionicons name={tab === t.key ? t.icon : `${t.icon}-outline`} size={22} color={tab === t.key ? colors.blue : colors.muted} />
              {t.key === 'ads' && newAds > 0 && (
                <Text maxFontSizeMultiplier={1.1} style={[styles.label, { position: 'absolute', top: -3, right: 2, minWidth: 20, paddingHorizontal: 5, borderRadius: 10, overflow: 'hidden', fontSize: 12, lineHeight: 20, textAlign: 'center', backgroundColor: colors.amber }]}>
                  {newAds > 99 ? '99+' : newAds}
                </Text>
              )}
            </View>
            <Text numberOfLines={1} maxFontSizeMultiplier={1.4} style={[styles.label, { fontSize: 13, textAlign: 'center', color: tab === t.key ? colors.blue : colors.muted }]}>{t.label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
