import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { AppState, Image, Text, useWindowDimensions, View } from 'react-native';
import { FleetMap } from '../FleetMap';
import { explain, supabase } from '../lib/supabase';
import { skipOrder, skippedOrders, tripOf } from '../lib/orders';
import { announceOrders, scheduleBusyReminder, sendCurrentPosition, startTracking, stopTracking } from '../lib/tracking';
import { truckPhoto } from '../lib/trucks';
import type { Call, Driver, FleetTruck, MyOrder, OpenOrder, Status, VehicleType } from '../lib/types';
import { Brand, Button, Choice, colors, Field, Notice, styles } from '../ui';
import { MyOrderCard, OpenOrderCard, WaitingOrders } from './OrderCards';

const REFRESH_MS = 20_000;
const ASK_ABOUT_CALLS_MS = 3 * 60 * 60 * 1000;

const STATUSES = [
  { value: 'free', label: 'Сул', color: colors.green, icon: 'checkmark-circle' },
  { value: 'busy', label: 'Ачаатай', color: colors.busy, icon: 'cube' },
  { value: 'off', label: 'Амарсан', color: colors.ink, icon: 'moon' },
] as const;

const NOW: Record<Status, { title: string; text: string; ground: string; color: string }> = {
  free: { title: 'Та сул байна', text: 'Захиалга ирвэл мэдэгдэнэ. Хэрэглэгч шууд залгаж ч болно.', ground: colors.mint, color: colors.free },
  busy: { title: 'Та ачаатай явж байна', text: 'Ажлаа дуусаад "Сул" болгоорой.', ground: colors.cream, color: '#8a4a00' },
  off: { title: 'Та амарч байна', text: 'Ажиллаж эхлэхдээ "Сул" дарна уу.', ground: colors.ground, color: colors.ink },
};

const NO_PERMISSION = 'Байршлын зөвшөөрөлгүйгээр хэрэглэгчид таныг харахгүй. Утасны тохиргооноос TeeverHub-д байршлыг зөвшөөрнө үү.';

type Props = { driver: Driver; types: VehicleType[]; reload: () => Promise<void>; asked: { order: number } | null };

export function MapTab({ driver, types, reload, asked }: Props) {
  const [fleet, setFleet] = useState<FleetTruck[]>([]);
  const [call, setCall] = useState<Call | null>(null);
  const [orders, setOrders] = useState<OpenOrder[]>([]);
  const [skipped, setSkipped] = useState<number[]>([]);
  const [shown, setShown] = useState<number | null>(asked?.order ?? null); // the order on the card; otherwise the nearest
  const [putOff, setPutOff] = useState<number[]>([]); // seen, and folded away to get at the rest of the screen
  const [mine, setMine] = useState<MyOrder | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { height } = useWindowDimensions();

  const refresh = useCallback(async () => {
    const [trucks, calls, open, taken] = await Promise.all([
      supabase.rpc('fleet'),
      supabase
        .from('calls')
        .select('id, created_at')
        .is('answered_at', null)
        .is('order_id', null) // those have a card of their own
        .gt('created_at', new Date(Date.now() - ASK_ABOUT_CALLS_MS).toISOString())
        .order('created_at', { ascending: false })
        .limit(1),
      supabase.rpc('open_orders'),
      supabase.rpc('my_order'),
    ]);
    if (trucks.data) setFleet(trucks.data);
    if (calls.data) setCall(calls.data[0] ?? null);
    setSkipped(await skippedOrders());
    if (open.data) setOrders(open.data);
    if (taken.data) setMine(taken.data[0] ?? null);
    if (open.data) announceOrders(open.data).catch(console.warn); // sooner than with the next position
  }, []);

  useEffect(() => {
    refresh();
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') refresh();
    }, REFRESH_MS);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [refresh]);

  // A tapped notification brings its order to the front.
  useEffect(() => {
    if (!asked) return;
    setShown(asked.order);
    setPutOff([]);
    refresh();
  }, [asked, refresh]);

  // Sharing stops when the phone restarts; pick it up again as soon as the app is opened.
  const onDuty = driver.status !== 'off';
  useEffect(() => {
    if (!onDuty) return;
    startTracking().then(
      (ok) => { if (!ok) setError(NO_PERMISSION); },
      () => setError('Байршил дамжуулж эхэлж чадсангүй. Утасныхаа байршлыг (GPS) асаана уу.'),
    );
  }, [onDuty]);

  // Covers both ways into a job: the button and an answered call.
  useEffect(() => {
    scheduleBusyReminder(driver.status === 'busy').catch(console.warn);
  }, [driver.status]);

  const change = async (status: Status) => {
    setBusy(true);
    setError('');
    try {
      if (status !== 'off' && !(await startTracking())) return setError(NO_PERMISSION);
      const { error } = await supabase.rpc('set_status', { p_status: status });
      if (error) return setError(explain(error));
      if (status === 'off') await stopTracking();
      await reload();
      if (status !== 'off') await sendCurrentPosition();
      await refresh();
    } catch {
      setError('Байршил олдсонгүй. Утасныхаа байршлыг (GPS) асаана уу.');
    } finally {
      setBusy(false);
    }
  };

  const answer = async (id: number, agreed: boolean, price: number | null) => {
    setError('');
    const { error } = await supabase.rpc('answer_call', { p_call: id, p_agreed: agreed, p_price: price });
    if (error) setError(explain(error));
    await Promise.all([reload(), refresh()]);
  };

  const take = async (order: OpenOrder) => {
    setError('');
    const { error } = await supabase.rpc('take_order', { p_order: order.id });
    if (error) setError(explain(error));
    await refresh();
  };

  // While the driver is still agreeing on one order, others wait.
  const offered = mine ? [] : orders.filter((o) => !skipped.includes(o.id));
  const chosen = offered.find((o) => o.id === shown && !putOff.includes(o.id));
  const offer = chosen ?? offered.find((o) => !putOff.includes(o.id));
  // It stays until the driver moves on: a nearer order must not slip under their finger.
  useEffect(() => {
    if (offer) setShown(offer.id);
  }, [offer?.id]);
  const others = fleet.filter((t) => t.id !== driver.id);
  const free = others.filter((t) => t.status === 'free').length;
  const now = NOW[driver.status];

  return (
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1 }}>
        <FleetMap trucks={fleet} me={driver.id} types={types} trip={mine ? tripOf(mine) : offer ? tripOf(offer) : null} />
        <View style={{ position: 'absolute', top: 12, left: 16, pointerEvents: 'none' }}><Brand /></View>
      </View>
      <View style={[styles.sheet, { padding: 16, gap: 12 }]}>
        {mine ? (
          <MyOrderCard key={mine.call_id} order={mine} maxHeight={height * 0.42} onAnswer={(agreed, price) => answer(mine.call_id, agreed, price)} />
        ) : offer ? (
          <OpenOrderCard
            key={offer.id}
            order={offer}
            index={offered.indexOf(offer)}
            count={offered.length}
            maxHeight={height * 0.32}
            onNext={() => {
              setPutOff([]);
              setShown(offered[(offered.indexOf(offer) + 1) % offered.length].id);
            }}
            onTake={() => take(offer)}
            onSkip={async () => setSkipped(await skipOrder(offer.id))}
            onLater={() => setPutOff(offered.map((o) => o.id))}
          />
        ) : call ? (
          <CallQuestion key={call.id} call={call} onAnswer={(agreed, price) => answer(call.id, agreed, price)} />
        ) : (
          <View style={[styles.card, { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, backgroundColor: now.ground }]}>
            <Image source={truckPhoto(driver.vehicle_type, driver.status === 'busy')} style={{ width: 84, height: 72 }} resizeMode="contain" />
            <View style={{ flex: 1 }}>
              <Text style={[styles.subtitle, { color: now.color }]}>{now.title}</Text>
              <Text style={styles.muted}>{now.text}</Text>
            </View>
          </View>
        )}
        {!mine && !offer && offered.length > 0 && <WaitingOrders count={offered.length} onOpen={() => setPutOff([])} />}
        {error !== '' && <Notice>{error}</Notice>}
        {/* An order needs the room, and an answer first. */}
        {!offer && (!mine || mine.agreed) && <Choice options={STATUSES} value={driver.status} onChange={change} disabled={busy} />}
        {!mine && !offer && (
          <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 18 }}>
            <Count color={colors.green}>{free} жолооч сул</Count>
            <Count color="#d97a00">{others.length - free} ачаатай</Count>
          </View>
        )}
      </View>
    </View>
  );
}

/** Also explains the dots beside the names on the map. */
function Count({ color, children }: { color: string; children: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: color }} />
      <Text style={styles.muted}>{children}</Text>
    </View>
  );
}

function CallQuestion({ call, onAnswer }: { call: Call; onAnswer: (agreed: boolean, price: number | null) => Promise<void> }) {
  const [price, setPrice] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (agreed: boolean) => {
    setBusy(true);
    await onAnswer(agreed, price ? Number(price) : null);
    setBusy(false);
  };
  const time = new Date(call.created_at);
  const clock = `${String(time.getHours()).padStart(2, '0')}:${String(time.getMinutes()).padStart(2, '0')}`;
  return (
    <View style={[styles.card, { backgroundColor: colors.cream }]}>
      <Text style={styles.subtitle}>{clock}-д хэрэглэгч залгасан. Тохирсон уу?</Text>
      <Field label="Тохирсон үнэ, төгрөг (заавал биш)" value={price} onChangeText={(v) => setPrice(v.replace(/\D/g, ''))} keyboardType="number-pad" maxLength={8} />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}><Button title="Тохирсон" onPress={() => submit(true)} busy={busy} /></View>
        <View style={{ flex: 1 }}><Button title="Үгүй" kind="secondary" onPress={() => submit(false)} disabled={busy} /></View>
      </View>
    </View>
  );
}
