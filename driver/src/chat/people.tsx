import Ionicons from '@expo/vector-icons/Ionicons';
import { type ComponentProps, createContext, type ReactNode, useContext } from 'react';
import { Image, KeyboardAvoidingView, Modal, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { truckPhoto } from '../lib/trucks';
import type { ChatDriver, ChatRoom } from '../lib/types';
import { colors, styles } from '../ui';

/** Everyone who can be in a chat, by id. */
export const People = createContext<Map<string, ChatDriver>>(new Map());
export const usePeople = () => useContext(People);

/** Each driver keeps one colour: strong for the name, soft behind the truck. */
const TINTS = [
  ['#1d4fc4', '#d9e4ff'], ['#b0420b', '#ffe2d1'], ['#14804a', '#d3f2df'], ['#8a2fb8', '#f0dcfb'],
  ['#a3195b', '#fcdbe8'], ['#00707a', '#cdf0f2'], ['#8a5a00', '#ffecc2'], ['#4a45c9', '#e2e0ff'],
];
export const tint = (id: string) => TINTS[[...id].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) % 9973, 7) % TINTS.length];

export function Avatar({ id, size = 40 }: { id: string; size?: number }) {
  const type = usePeople().get(id)?.vehicle_type ?? 'porter';
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', backgroundColor: tint(id)[1] }}>
      <Image source={truckPhoto(type)} style={{ width: size * 0.84, height: size * 0.84 }} resizeMode="contain" />
    </View>
  );
}

export const roomName = (room: ChatRoom) => room.name ?? 'Бүх жолооч';
export const roomKey = (room: ChatRoom) => String(room.id ?? 'all');

export function RoundButton({ icon, label, onPress, color = colors.blue, background = colors.ground, size = 48 }: {
  icon: ComponentProps<typeof Ionicons>['name']; label: string; onPress: () => void; color?: string; background?: string; size?: number;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: background }, pressed && styles.pressed]}
    >
      <Ionicons name={icon} size={size * 0.46} color={color} />
    </Pressable>
  );
}

/** Slides up over the chat; a tap outside or the phone's back button closes it. */
export function Sheet({ title, onClose, children, tall }: { title: string; onClose: () => void; children: ReactNode; tall?: boolean }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal transparent visible animationType="slide" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1, justifyContent: 'flex-end' }}>
        <Pressable accessible={false} importantForAccessibility="no" onPress={onClose} style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: '#16203a66' }} />
        <View
          style={[
            { maxHeight: '88%', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 16, paddingBottom: 16 + insets.bottom, gap: 14, backgroundColor: colors.white },
            tall && { height: '88%' },
          ]}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Text numberOfLines={1} style={[styles.title, { flex: 1 }]}>{title}</Text>
            <RoundButton icon="close" label="Хаах" color={colors.ink} onPress={onClose} />
          </View>
          {children}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
