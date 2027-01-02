import AsyncStorage from '@react-native-async-storage/async-storage';
import type { MyOrder, OpenOrder, Trip } from './types';

type Ends = Pick<OpenOrder, 'price_from' | 'price_to' | 'from_label' | 'to_label'>;

export const money = (n: number) => String(n).replace(/\B(?=(\d{3})+$)/g, '\u00a0');

/** The estimate the customer saw, helpers included. */
export const showPrice = ({ price_from: from, price_to: to }: Ends) =>
  from === null || to === null ? 'Үнэ тохирно' : from === to ? `${money(from)} ₮` : `${money(from)}–${money(to)} ₮`;

export const km = (m: number) => `${(m / 1000).toFixed(1)} км`;
export const ON_MAP = 'Зураг дээрх цэг';
export const route = (o: Ends) => `${o.from_label || ON_MAP} → ${o.to_label || ON_MAP}`;
export const helpersText = (n: number) => `${n} туслах хүн хэрэгтэй`;
/** Opens the phone's own map app at a place. */
export const mapLink = (lat: number, lng: number) => `https://maps.google.com/?q=${lat.toFixed(6)},${lng.toFixed(6)}`;

export const agoText = (created: string) => {
  const minutes = Math.floor((Date.now() - Date.parse(created)) / 60_000);
  return minutes < 1 ? 'Дөнгөж сая' : `${minutes} минутын өмнө`;
};

/** What the map shows of an order, or null when the server gave no places. */
export function tripOf(order: OpenOrder | MyOrder): Trip | null {
  const { from_lat, from_lng, to_lat, to_lng } = order;
  if (from_lat === undefined || from_lng === undefined || to_lat === undefined || to_lng === undefined) return null;
  const taken = 'call_id' in order && 'agreed' in order;
  return {
    key: taken ? `mine-${order.call_id}` : `open-${(order as OpenOrder).id}`,
    exact: taken,
    from: { lat: from_lat, lng: from_lng, name: order.from_label || ON_MAP },
    to: { lat: to_lat, lng: to_lng, name: order.to_label || ON_MAP },
  };
}

// Orders the driver passed over, on the screen or in the notification. Kept on the phone, so they stay away after a restart.
const SKIPPED = 'skipped-orders';
let skipped: number[] | null = null;

export async function skippedOrders(): Promise<number[]> {
  const saved: number[] = JSON.parse((await AsyncStorage.getItem(SKIPPED)) ?? '[]');
  return (skipped ??= saved); // another call may have been quicker
}

export async function skipOrder(id: number): Promise<number[]> {
  skipped = [...(await skippedOrders()).filter((o) => o !== id), id].slice(-50);
  const now = skipped;
  await AsyncStorage.setItem(SKIPPED, JSON.stringify(now));
  return now;
}

export type { MyOrder, OpenOrder };
