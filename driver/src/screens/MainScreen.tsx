import Ionicons from '@expo/vector-icons/Ionicons';
import * as Notifications from 'expo-notifications';
import { useEffect, useState } from 'react';
import { BackHandler, Pressable, Text, View } from 'react-native';
import type { Driver, VehicleType } from '../lib/types';
import { colors, styles } from '../ui';
import { ChatTab } from './ChatTab';
import { MapTab } from './MapTab';
import { ProfileTab } from './ProfileTab';

const TABS = [
  { key: 'map', label: 'Газрын зураг', icon: 'map' },
  { key: 'chat', label: 'Чат', icon: 'chatbubbles' },
  { key: 'profile', label: 'Профайл', icon: 'person' },
] as const;

type Props = { driver: Driver; types: VehicleType[]; reload: () => Promise<void>; onEdit: () => void };

export function MainScreen({ driver, types, reload, onEdit }: Props) {
  const [tab, setTab] = useState<(typeof TABS)[number]['key']>('map');

  useEffect(() => {
    if (tab === 'map') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setTab('map');
      return true;
    });
    return () => sub.remove();
  }, [tab]);

  // Orders and calls are answered on the map tab.
  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener(() => setTab('map'));
    return () => sub.remove();
  }, []);

  return (
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1 }}>
        {tab === 'map' && <MapTab driver={driver} types={types} reload={reload} />}
        {tab === 'chat' && <ChatTab driverId={driver.id} />}
        {tab === 'profile' && <ProfileTab driver={driver} types={types} onEdit={onEdit} />}
      </View>
      <View accessibilityRole="tablist" style={{ flexDirection: 'row', paddingHorizontal: 8, borderTopWidth: 1, borderColor: colors.line, backgroundColor: colors.white }}>
        {TABS.map((t) => (
          <Pressable
            key={t.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === t.key }}
            onPress={() => setTab(t.key)}
            style={{ flex: 1, minHeight: 64, gap: 3, alignItems: 'center', justifyContent: 'center' }}
          >
            <View style={{ paddingHorizontal: 18, paddingVertical: 3, borderRadius: 14, backgroundColor: tab === t.key ? colors.ground : colors.white }}>
              <Ionicons name={tab === t.key ? t.icon : `${t.icon}-outline`} size={22} color={tab === t.key ? colors.blue : colors.muted} />
            </View>
            <Text style={[styles.label, { fontSize: 13, color: tab === t.key ? colors.blue : colors.muted }]}>{t.label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
