import Ionicons from '@expo/vector-icons/Ionicons';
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

  return (
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1 }}>
        {tab === 'map' && <MapTab driver={driver} types={types} reload={reload} />}
        {tab === 'chat' && <ChatTab driverId={driver.id} />}
        {tab === 'profile' && <ProfileTab driver={driver} types={types} onEdit={onEdit} />}
      </View>
      <View accessibilityRole="tablist" style={{ flexDirection: 'row', borderTopWidth: 1, borderColor: colors.line }}>
        {TABS.map((t) => (
          <Pressable
            key={t.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === t.key }}
            onPress={() => setTab(t.key)}
            style={{ flex: 1, minHeight: 60, gap: 2, alignItems: 'center', justifyContent: 'center' }}
          >
            <Ionicons name={t.icon} size={22} color={tab === t.key ? colors.blue : colors.muted} />
            <Text style={[styles.label, { fontSize: 13, color: tab === t.key ? colors.blue : colors.muted }]}>{t.label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
