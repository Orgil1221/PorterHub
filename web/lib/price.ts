import type { VehicleType } from "./types";

/** One person who comes with the driver to load, carry and unload, in tugrik. */
export const HELPER_PRICE = 50_000;
export const MAX_HELPERS = 4; // the database allows no more: see the orders table

export type Range = { price_from: number | null; price_to: number | null };

/** What a trip usually costs, or null where no prices are set. */
export const estimate = (type: VehicleType | undefined, helpers = 0): Range =>
  type?.price_from == null || type.price_to == null
    ? { price_from: null, price_to: null }
    : { price_from: type.price_from + helpers * HELPER_PRICE, price_to: type.price_to + helpers * HELPER_PRICE };

export const money = (n: number) => String(n).replace(/\B(?=(\d{3})+$)/g, "\u00a0");
export const showPrice = ({ price_from: from, price_to: to }: Range) =>
  from === null || to === null ? "" : from === to ? `${money(from)}\u00a0₮` : `${money(from)}–${money(to)}\u00a0₮`;
/** Short enough for a button: "100–150 мян.". */
export const shortPrice = ({ price_from: from, price_to: to }: Range) =>
  from === null || to === null ? "" : `${from === to ? from / 1000 : `${from / 1000}–${to / 1000}`}\u00a0мян.`;

// Streets are about this much longer than the straight line in Ulaanbaatar, measured on the routes in demo/routes.json.
const DETOUR = 1.35;
type Point = { lat: number; lng: number };
export const roadMetres = (a: Point, b: Point) => Math.round((straight(a, b) * DETOUR) / 100) * 100;
/** The length of the way the page found, if it can be true; otherwise the estimate. */
export const checkedMetres = (found: unknown, a: Point, b: Point) =>
  typeof found === "number" && Number.isInteger(found) && found > straight(a, b) - 500 && found < straight(a, b) * 4 + 5000 && found >= 0 ? found : roadMetres(a, b);
function straight(a: Point, b: Point): number {
  const north = (b.lat - a.lat) * 111_320;
  const east = (b.lng - a.lng) * 111_320 * Math.cos((a.lat * Math.PI) / 180);
  return Math.hypot(north, east);
}
