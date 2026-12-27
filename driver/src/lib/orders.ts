import type { MyOrder, OpenOrder } from './types';

type Trip = Pick<OpenOrder, 'price_from' | 'price_to' | 'from_label' | 'to_label'>;

export const money = (n: number) => String(n).replace(/\B(?=(\d{3})+$)/g, '\u00a0');

/** The estimate the customer saw, helpers included. */
export const showPrice = ({ price_from: from, price_to: to }: Trip) =>
  from === null || to === null ? 'Үнэ тохирно' : from === to ? `${money(from)} ₮` : `${money(from)}–${money(to)} ₮`;

export const km = (m: number) => `${(m / 1000).toFixed(1)} км`;
export const ON_MAP = 'Зураг дээрх цэг';
export const route = (o: Trip) => `${o.from_label || ON_MAP} → ${o.to_label || ON_MAP}`;
/** Opens the phone's own map app at a place. */
export const mapLink = (lat: number, lng: number) => `https://maps.google.com/?q=${lat.toFixed(6)},${lng.toFixed(6)}`;

export type { MyOrder, OpenOrder };
