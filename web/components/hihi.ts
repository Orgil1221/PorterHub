import { configure, services } from "@hihimn/maps";
import type { Point } from "./map-view";

const KEY = process.env.NEXT_PUBLIC_HIHI_KEY ?? "";

/** Call before using anything of HiHi's. */
export function setUpHihi() {
  configure({
    key: KEY,
    // Test keys work only on HiHi's test servers.
    ...(KEY.startsWith("hihi_pk_test_") && { tilesOrigin: "https://dev-tiles.hihi.mn", apiOrigin: "https://dev-api.hihi.mn" }),
  });
}

export type Found = { id: string; label: string; detail: string; at: Point };
export type Credit = { id: string; text: string; url: string | null };
export type Results = { places: Found[]; credits: Credit[] };

// Ulaanbaatar with its outskirts, from Songino to Nalaikh.
const CITY = { south: 47.68, north: 48.25, west: 106.35, east: 107.55 };
const inCity = ({ lat, lng }: Point) => lat > CITY.south && lat < CITY.north && lng > CITY.west && lng < CITY.east;

/** One search from first letter to choice, so that HiHi counts its keystrokes together. */
// crypto.randomUUID is missing on plain http, as when a phone opens the demo.
export const newSession = () => {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
};

type Item = { id: string; label: string; location: Point | null; sublabel?: string | null };
function results(items: Item[], credits: Credit[]): Results {
  const places: Found[] = [];
  for (const { id, label, sublabel, location } of items) {
    if (!location || !inCity(location)) continue;
    const detail = sublabel && sublabel !== label ? sublabel : "";
    // The same place is often listed as a landmark and again as a building.
    if (!places.some((p) => p.label === label && p.detail === detail)) places.push({ id, label, detail, at: location });
  }
  return { places, credits };
}

// Rounded, so nobody's exact position is sent with what they type.
const around = ({ lat, lng }: Point) => ({ lat: Number(lat.toFixed(2)), lng: Number(lng.toFixed(2)) });

const seen = new Map<string, Results>(); // for this visit: deleting a letter does not ask again

/** Places that match what is typed so far. */
export async function suggest(text: string, near: Point, session: string, signal: AbortSignal): Promise<Results> {
  const key = text.toLowerCase();
  const known = seen.get(key);
  if (known) return known;
  setUpHihi();
  const answer = await services.suggest({ q: text, ...around(near), limit: 8, lang: "mn", sessionToken: session }, { signal });
  const found = results(answer.items, answer.attribution);
  seen.set(key, found);
  return found;
}

/** What is at a point: the nearest address, or its street and district. */
export async function nameOf(at: Point): Promise<string> {
  setUpHihi();
  return (await services.reverse({ lat: at.lat, lng: at.lng, lang: "mn" })).label;
}

const ways = new Map<string, { path: Point[]; metres: number }>(); // for this visit: HiHi counts every question

/** The best way by car, or null where no road leads. */
export async function findWay(from: Point, to: Point): Promise<{ path: Point[]; metres: number } | null> {
  const key = [from.lat, from.lng, to.lat, to.lng].map((n) => n.toFixed(5)).join();
  const known = ways.get(key);
  if (known) return known;
  setUpHihi();
  const { routes } = await services.directions({ profile: "car", origin: { location: from }, destination: { location: to }, geometry: "geojson", steps: false });
  const [best] = routes;
  if (!best || typeof best.geometry === "string") return null;
  const way = { path: best.geometry.coordinates.map(([lng, lat]) => ({ lat, lng })), metres: Math.round(best.distanceM) };
  ways.set(key, way);
  return way;
}

/** A full address, such as "СБД 1-р хороо 15-р байр". */
export async function findAddress(text: string, near: Point, session: string): Promise<Results> {
  setUpHihi();
  const answer = await services.geocode({ q: text, ...around(near), limit: 5, lang: "mn", sessionToken: session });
  return results(answer.items, answer.attribution);
}
