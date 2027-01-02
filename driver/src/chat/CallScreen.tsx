import Ionicons from '@expo/vector-icons/Ionicons';
import { StatusBar } from 'expo-status-bar';
import { type ComponentProps, useRef } from 'react';
import { Animated, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { ChatRoom } from '../lib/types';
import { colors, styles } from '../ui';
import { Avatar, roomName, tint, usePeople } from './people';

const dark = { ground: '#1e1f22', panel: '#2b2d31', key: '#404249', text: '#f2f3f5', faint: '#b5bac1', red: '#da373c' };
const SHOWN = 6;

/** What a voice call will look like. Calls do not work yet: nothing connects, and every control says "soon". */
export function CallScreen({ room, driverId, onClose }: { room: ChatRoom; driverId: string; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const people = usePeople();
  const pulse = useRef(new Animated.Value(1)).current;
  const soon = () =>
    Animated.sequence([
      Animated.timing(pulse, { toValue: 1.12, duration: 110, useNativeDriver: true }),
      Animated.spring(pulse, { toValue: 1, friction: 4, useNativeDriver: true }),
    ]).start();

  const everyone = room.members ?? [...people.keys()];
  const others = everyone.filter((id) => id !== driverId);
  const tiles = [driverId, ...others].slice(0, everyone.length > SHOWN ? SHOWN - 1 : SHOWN);
  const rest = others.length + 1 - tiles.length;

  const key = (icon: ComponentProps<typeof Ionicons>['name'], label: string) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}, тун удахгүй`}
      onPress={soon}
      style={({ pressed }) => [{ width: 58, height: 58, borderRadius: 29, alignItems: 'center', justifyContent: 'center', backgroundColor: dark.key }, pressed && styles.pressed]}
    >
      <Ionicons name={icon} size={26} color={dark.text} />
    </Pressable>
  );

  return (
    <Modal visible animationType="slide" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <StatusBar style="light" />
      <View style={{ flex: 1, paddingTop: insets.top, paddingBottom: insets.bottom + 12, backgroundColor: dark.ground }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12 }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Чат руу буцах" onPress={onClose} style={{ width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: dark.panel }}>
            <Ionicons name="chevron-down" size={26} color={dark.text} />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text numberOfLines={1} style={[styles.subtitle, { color: dark.text }]}>{room.emoji ?? '🚛'} {roomName(room)}</Text>
            <Text style={[styles.muted, { color: dark.faint }]}>Дуут дуудлага, {everyone.length} жолооч</Text>
          </View>
        </View>

        <ScrollView contentContainerStyle={{ flexGrow: 1, flexDirection: 'row', flexWrap: 'wrap', alignContent: 'center', padding: 6 }}>
          {tiles.map((id) => (
            <View key={id} style={{ width: tiles.length > 2 ? '50%' : '100%', padding: 6 }}>
              <View style={{ height: tiles.length > 2 ? 150 : 210, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: tint(id)[0], opacity: 0.72 }}>
                <Avatar id={id} size={84} />
                <View style={{ position: 'absolute', left: 8, bottom: 8, maxWidth: '88%', flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 9, paddingVertical: 4, borderRadius: 10, backgroundColor: '#000000a6' }}>
                  <Ionicons name="mic-off" size={14} color={dark.text} />
                  <Text numberOfLines={1} style={[styles.label, { flexShrink: 1, fontSize: 13, color: dark.text }]}>{id === driverId ? 'Та' : people.get(id)?.name ?? 'Жолооч'}</Text>
                </View>
              </View>
            </View>
          ))}
          {rest > 0 && (
            <View style={{ width: '50%', padding: 6 }}>
              <View style={{ height: 150, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: dark.panel }}>
                <Text style={[styles.title, { color: dark.text }]}>+{rest}</Text>
              </View>
            </View>
          )}
        </ScrollView>

        <Animated.View accessibilityLiveRegion="polite" style={{ margin: 12, padding: 14, gap: 2, borderRadius: 18, alignItems: 'center', backgroundColor: colors.amber, transform: [{ scale: pulse }] }}>
          <Text style={styles.subtitle}>Тун удахгүй</Text>
          <Text style={[styles.text, { fontSize: 15, lineHeight: 21, textAlign: 'center' }]}>Дуут дуудлага бэлдэж байна. Одоохондоо дуут мессеж илгээгээрэй.</Text>
        </Animated.View>

        <View style={{ flexDirection: 'row', alignSelf: 'center', gap: 14, padding: 12, borderRadius: 42, backgroundColor: dark.panel }}>
          {key('mic', 'Микрофон')}
          {key('volume-high', 'Чанга яригч')}
          {key('person-add', 'Жолооч урих')}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Дуудлагын дэлгэцийг хаах"
            onPress={onClose}
            style={({ pressed }) => [{ width: 76, height: 58, borderRadius: 29, alignItems: 'center', justifyContent: 'center', backgroundColor: dark.red }, pressed && styles.pressed]}
          >
            <Ionicons name="call" size={28} color={dark.text} style={{ transform: [{ rotate: '135deg' }] }} />
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}
