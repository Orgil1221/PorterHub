import Ionicons from '@expo/vector-icons/Ionicons';
import { type ReactNode, useState } from 'react';
import { Linking, Pressable, Text, View } from 'react-native';
import { km, mapLink, type MyOrder, ON_MAP, type OpenOrder, showPrice } from '../lib/orders';
import { Button, colors, Field, styles } from '../ui';

function Stops({ order, places }: { order: OpenOrder | MyOrder; places?: { from: string; to: string } }) {
  const stops = [
    { name: order.from_label, color: colors.blue, link: places?.from, action: 'Ачих газрыг газрын зураг дээр нээх' },
    { name: order.to_label, color: colors.amber, link: places?.to, action: 'Буулгах газрыг газрын зураг дээр нээх' },
  ];
  return (
    <View style={{ gap: places ? 0 : 4 }}>
      {stops.map(({ name, color, link, action }) => (
        <Pressable
          key={action}
          disabled={!link}
          accessibilityRole={link ? 'link' : undefined}
          accessibilityHint={link ? action : undefined}
          onPress={() => link && Linking.openURL(link)}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: link ? 44 : undefined }}
        >
          <View style={{ width: 12, height: 12, borderRadius: 6, borderWidth: 3, borderColor: color }} />
          <Text numberOfLines={2} style={[styles.text, { flex: 1 }]}>{name || ON_MAP}</Text>
          {link && <Ionicons name="navigate" size={20} color={colors.blue} />}
        </Pressable>
      ))}
    </View>
  );
}

function Details({ order, children }: { order: OpenOrder | MyOrder; children?: ReactNode }) {
  return (
    <>
      <Text style={styles.muted}>
        {[`${km(order.distance_m)} зам`, order.helpers > 0 && `${order.helpers} туслах хүн хэрэгтэй`].filter(Boolean).join(', ')}
        {children}
      </Text>
      {order.cargo !== '' && <Text numberOfLines={3} style={styles.text}>{order.cargo}</Text>}
    </>
  );
}

/** An order nobody has taken yet. */
export function OpenOrderCard({ order, more, onTake, onSkip }: { order: OpenOrder; more: number; onTake: () => Promise<void>; onSkip: () => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <View style={[styles.card, { backgroundColor: colors.cream }]}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
        <Text style={styles.subtitle}>Шинэ захиалга</Text>
        <Text style={styles.muted}>Танаас {km(order.away_m)}</Text>
      </View>
      <Stops order={order} />
      <Text style={[styles.subtitle, { color: colors.free }]}>{showPrice(order)}</Text>
      <Details order={order}>{more > 0 && `. Өөр ${more} захиалга бий`}</Details>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}>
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
        <View style={{ flex: 1 }}><Button title="Өнгөрөөх" kind="secondary" onPress={onSkip} disabled={busy} /></View>
      </View>
    </View>
  );
}

/** The order this driver took: call the customer, say how it went, then drive to it. */
export function MyOrderCard({ order, onAnswer }: { order: MyOrder; onAnswer: (agreed: boolean, price: number | null) => Promise<void> }) {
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
      <Text style={styles.subtitle}>{order.agreed ? 'Таны ажил' : 'Хэрэглэгч рүү залгаж тохирно уу'}</Text>
      <Stops order={order} places={places} />
      <Details order={order}>{!order.agreed && `. Баримжаа: ${showPrice(order)}`}</Details>
      <Button title={`${phone} руу залгах`} icon="call" kind={order.agreed ? 'secondary' : 'primary'} onPress={() => Linking.openURL(`tel:+976${order.phone}`)} />
      {!order.agreed && (
        <>
          <Field label="Тохирсон үнэ, төгрөг (заавал биш)" value={price} onChangeText={(v) => setPrice(v.replace(/\D/g, ''))} keyboardType="number-pad" maxLength={8} />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}><Button title="Тохирсон" onPress={() => submit(true)} busy={busy} /></View>
            <View style={{ flex: 1 }}><Button title="Тохироогүй" kind="secondary" onPress={() => submit(false)} disabled={busy} /></View>
          </View>
        </>
      )}
    </View>
  );
}
