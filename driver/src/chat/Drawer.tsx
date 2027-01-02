import { useEffect, useRef, useState } from 'react';
import { Animated, Modal, PanResponder, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { ChatRoom } from '../lib/types';
import { Button, colors, styles } from '../ui';
import { roomKey, roomName, usePeople } from './people';

type Props = {
  rooms: ChatRoom[];
  open: ChatRoom;
  unread: (room: ChatRoom) => boolean;
  onChoose: (room: ChatRoom) => void;
  onNew: () => void;
  onClose: () => void;
};

/** The list of chats, sliding in from the left. A swipe back, a tap beside it or the back button puts it away. */
export function Drawer({ rooms, open, unread, onChoose, onNew, onClose }: Props) {
  const insets = useSafeAreaInsets();
  const everyone = usePeople().size;
  const width = Math.min(340, useWindowDimensions().width * 0.84);
  const x = useRef(new Animated.Value(-width)).current;
  const [leaving, setLeaving] = useState(false);

  const show = () => Animated.timing(x, { toValue: 0, duration: 220, useNativeDriver: true }).start();
  /** Slides away first, then does what was chosen. */
  const leave = (then?: () => void) => {
    if (leaving) return;
    setLeaving(true);
    Animated.timing(x, { toValue: -width, duration: 170, useNativeDriver: true }).start(() => {
      onClose();
      then?.();
    });
  };
  const actions = useRef({ show, leave });
  actions.current = { show, leave };
  useEffect(() => actions.current.show(), []);

  const swipe = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, g) => g.dx < -12 && Math.abs(g.dx) > 2 * Math.abs(g.dy),
      onPanResponderMove: (_, g) => x.setValue(Math.min(0, g.dx)),
      onPanResponderRelease: (_, g) => (g.dx < -60 || g.vx < -0.4 ? actions.current.leave() : actions.current.show()),
      onPanResponderTerminate: () => actions.current.show(),
    }),
  ).current;

  return (
    <Modal transparent visible animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={() => leave()}>
      <View style={{ flex: 1 }} {...swipe.panHandlers}>
        <Animated.View style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: '#16203a80', opacity: x.interpolate({ inputRange: [-width, 0], outputRange: [0, 1] }) }}>
          <Pressable accessible={false} importantForAccessibility="no" style={{ flex: 1 }} onPress={() => leave()} />
        </Animated.View>
        <Animated.View
          style={{ width, flex: 1, paddingTop: insets.top + 12, paddingBottom: insets.bottom + 12, borderTopRightRadius: 24, borderBottomRightRadius: 24, backgroundColor: colors.white, transform: [{ translateX: x }] }}
        >
          <Text style={[styles.title, { paddingHorizontal: 20, paddingBottom: 10 }]}>Чатууд</Text>
          <ScrollView contentContainerStyle={{ paddingHorizontal: 10, gap: 2 }}>
            {rooms.map((room) => {
              const on = room === open;
              const fresh = unread(room);
              const count = `${room.members?.length ?? everyone} жолооч`;
              return (
                <Pressable
                  key={roomKey(room)}
                  accessibilityRole="button"
                  accessibilityLabel={`${roomName(room)}, ${count}${fresh ? ', шинэ мессежтэй' : ''}`}
                  accessibilityState={{ selected: on }}
                  onPress={() => leave(() => onChoose(room))}
                  style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 68, paddingHorizontal: 10, borderRadius: 18, backgroundColor: on ? '#e4ecff' : colors.white }, pressed && { backgroundColor: colors.ground }]}
                >
                  <View style={{ width: 48, height: 48, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? colors.white : colors.ground }}>
                    <Text style={{ fontSize: 24, lineHeight: 32 }}>{room.emoji ?? '🚛'}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text numberOfLines={1} style={[styles.label, { fontSize: 17, color: on ? colors.blue : colors.ink }]}>{roomName(room)}</Text>
                    <Text style={[styles.muted, fresh && { color: colors.ink }]}>{fresh ? 'Шинэ мессежтэй' : count}</Text>
                  </View>
                  {fresh && <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: '#e5342a' }} />}
                </Pressable>
              );
            })}
          </ScrollView>
          <View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
            <Button title="Шинэ групп" icon="add" onPress={() => leave(onNew)} />
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}
