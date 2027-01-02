import Ionicons from '@expo/vector-icons/Ionicons';
import { type ComponentProps, type ReactNode, useState } from 'react';
import { Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { agoText, helpersText, km, mapLink, type MyOrder, ON_MAP, type OpenOrder, showPrice } from '../lib/orders';
import { Button, colors, Field, styles } from '../ui';

/** Where from and where to, in the colours of the pins on the map. */
function Stops({ order, places }: { order: OpenOrder | MyOrder; places?: { from: string; to: string } }) {
  const stops = [
    {
      title: 'Хаанаас', detail: 'away_m' in order ? `танаас ${km(order.away_m)}` : '', name: order.from_label,
      color: colors.blue, icon: 'arrow-up', on: colors.white, link: places?.from, action: 'Ачих газрыг газрын зураг дээр нээх',
    },
    {
      title: 'Хаашаа', detail: `${km(order.distance_m)} зам`, name: order.to_label,
      color: colors.amber, icon: 'arrow-down', on: colors.ink, link: places?.to, action: 'Буулгах газрыг газрын зураг дээр нээх',
    },
  ] as const;
  return (
    <View>
      {stops.map(({ title, detail, name, color, icon, on, link, action }, i) => (
        <Pressable
          key={title}
          disabled={!link}
          accessible
          accessibilityRole={link ? 'link' : undefined}
          accessibilityHint={link ? action : undefined}
          onPress={() => link && Linking.openURL(link)}
          style={{ flexDirection: 'row', gap: 12 }}
        >
          <View style={{ alignItems: 'center' }}>
            <View style={{ width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: color }}>
              <Ionicons name={icon} size={17} color={on} />
            </View>
            {i === 0 && <View style={{ flex: 1, width: 3, marginVertical: 3, borderRadius: 2, backgroundColor: colors.line }} />}
          </View>
          <View style={{ flex: 1, paddingBottom: i === 0 ? 12 : 0 }}>
            <Text style={styles.muted}>{title}{detail !== '' && `, ${detail}`}</Text>
            <Text numberOfLines={2} style={[styles.label, { fontSize: 17, lineHeight: 23 }]}>{name || ON_MAP}</Text>
          </View>
          {link && <Ionicons name="navigate-circle" size={34} color={colors.blue} style={{ alignSelf: 'flex-start', marginTop: 4 }} />}
        </Pressable>
      ))}
    </View>
  );
}

function Detail({ icon, children }: { icon: ComponentProps<typeof Ionicons>['name']; children: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', gap: 12 }}>
      <Ionicons name={icon} size={20} color={colors.muted} style={{ width: 28, textAlign: 'center', marginTop: 1 }} />
      <Text numberOfLines={3} style={[styles.text, { flex: 1 }]}>{children}</Text>
    </View>
  );
}

function Details({ order }: { order: OpenOrder | MyOrder }) {
  return (
    <>
      {order.cargo !== '' && <Detail icon="cube-outline">{order.cargo}</Detail>}
      {order.helpers > 0 && <Detail icon="people-outline">{helpersText(order.helpers)}</Detail>}
    </>
  );
}

function IconButton({ icon, label, onPress, disabled }: { icon: ComponentProps<typeof Ionicons>['name']; label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.ground }, pressed && styles.pressed]}
    >
      <Ionicons name={icon} size={22} color={colors.ink} />
    </Pressable>
  );
}

type OpenOrderProps = {
  order: OpenOrder;
  index: number;
  count: number;
  maxHeight: number;
  onNext: () => void;
  onTake: () => Promise<void>;
  onSkip: () => void;
  onLater: () => void;
};

/** An order nobody has taken yet. Its two ends are on the map above. */
export function OpenOrderCard({ order, index, count, maxHeight, onNext, onTake, onSkip, onLater }: OpenOrderProps) {
  const [busy, setBusy] = useState(false);
  return (
    <View style={{ gap: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Text style={styles.subtitle}>Шинэ захиалга</Text>
          <Text style={styles.muted}>{agoText(order.created_at)}</Text>
        </View>
        {count > 1 && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${count} захиалгын ${index + 1} дэх. Дараагийнх`}
            disabled={busy}
            onPress={onNext}
            style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 4, height: 44, borderRadius: 22, paddingLeft: 16, paddingRight: 10, backgroundColor: colors.ground }, pressed && styles.pressed]}
          >
            <Text style={styles.label}>{index + 1}/{count}</Text>
            <Ionicons name="chevron-forward" size={20} color={colors.ink} />
          </Pressable>
        )}
        <IconButton icon="chevron-down" label="Дараа үзэх" onPress={onLater} disabled={busy} />
      </View>
      <ScrollView style={{ flexGrow: 0, maxHeight }} contentContainerStyle={{ gap: 12 }}>
        <Text style={[styles.title, { fontSize: 26, lineHeight: 32, color: colors.free }]}>{showPrice(order)}</Text>
        <Stops order={order} />
        <Details order={order} />
      </ScrollView>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 2 }}><Button title="Өнгөрөөх" kind="secondary" onPress={onSkip} disabled={busy} /></View>
        <View style={{ flex: 3 }}>
          <Button
            title="Авах"
            busy={busy}
            onPress={async () => {
              setBusy(true);
              await onTake();
              setBusy(false);
            }}
          />
        </View>
      </View>
    </View>
  );
}

/** Orders the driver put off for a moment. */
export function WaitingOrders({ count, onOpen }: { count: number; onOpen: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onOpen}
      style={({ pressed }) => [styles.card, { flexDirection: 'row', alignItems: 'center', minHeight: 54, paddingVertical: 10, backgroundColor: colors.cream }, pressed && styles.pressed]}
    >
      <Ionicons name="cube" size={22} color={colors.busy} />
      <Text style={[styles.label, { flex: 1 }]}>{count} захиалга хүлээж байна</Text>
      <Ionicons name="chevron-up" size={22} color={colors.ink} />
    </Pressable>
  );
}

/** The order this driver took: call the customer, say how it went, then drive to it. */
export function MyOrderCard({ order, maxHeight, onAnswer }: { order: MyOrder; maxHeight: number; onAnswer: (agreed: boolean, price: number | null) => Promise<void> }) {
  const [price, setPrice] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (agreed: boolean) => {
    setBusy(true);
    await onAnswer(agreed, price ? Number(price) : null);
    setBusy(false);
  };
  const places = { from: mapLink(order.from_lat, order.from_lng), to: mapLink(order.to_lat, order.to_lng) };
  const phone = `${order.phone.slice(0, 4)}-${order.phone.slice(4)}`;
  return (
    <View style={[styles.card, { backgroundColor: order.agreed ? colors.mint : colors.cream }]}>
      <ScrollView style={{ flexGrow: 0, maxHeight }} contentContainerStyle={{ gap: 10 }} keyboardShouldPersistTaps="handled">
        <Text style={styles.subtitle}>{order.agreed ? 'Таны ажил' : 'Хэрэглэгч рүү залгаж тохирно уу'}</Text>
        <Stops order={order} places={places} />
        <Details order={order} />
        {!order.agreed && <Detail icon="cash-outline">Баримжаа үнэ: {showPrice(order)}</Detail>}
        <Button title={`${phone} руу залгах`} icon="call" kind={order.agreed ? 'secondary' : 'primary'} onPress={() => Linking.openURL(`tel:+976${order.phone}`)} />
        {!order.agreed && (
          <Field label="Тохирсон үнэ, төгрөг (заавал биш)" value={price} onChangeText={(v) => setPrice(v.replace(/\D/g, ''))} keyboardType="number-pad" maxLength={8} />
        )}
      </ScrollView>
      {!order.agreed && (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1 }}><Button title="Тохирсон" onPress={() => submit(true)} busy={busy} /></View>
          <View style={{ flex: 1 }}><Button title="Тохироогүй" kind="secondary" onPress={() => submit(false)} disabled={busy} /></View>
        </View>
      )}
    </View>
  );
}
