// The website without a database, for showing it online before real drivers join: NEXT_PUBLIC_ONLINE_DEMO=1.
// Drivers are invented and have no phone number. Nothing is stored but a cookie with the visitor's own pretend job.
import "server-only";
import { cookies } from "next/headers";
import { ADS, DRIVERS } from "@/demo/data.mjs";
import ROUTES from "@/demo/routes.json";
import { dayFromNow } from "./ads";
import type { Ad, CustomerOrder, Job, MyTruck, Truck, VehicleType } from "./types";

const ANSWER_AFTER_S = 20; // a called driver "agrees" after this long
const JOB_LASTS_S = 200; // and is free again this long after the call
const COOKIE = "demo-job";
const ORDER_COOKIE = "demo-order";
const TAKEN_AFTER_S = 20; // the nearest driver takes an order after this long

const T = (code: string, name: string, description: string, price_from: number | null = null, price_to: number | null = null): VehicleType => ({
  code, name, description, active: true, price_from, price_to,
});
/** As in supabase/migrations. */
export const DEMO_TYPES = [
  T("porter", "Портер", "1 тонн хүртэл, тэвш 2.9 × 1.6 м", 100_000, 150_000),
  T("bongo", "Бонго", "1 тонн хүртэл, тэвш 2.9 × 1.6 м", 100_000, 150_000),
  T("amjirgaa", "Амжиргаа", "350 кг хүртэл, тэвш 1.9 × 1.4 м", 70_000, 80_000),
  T("mayati", "Маяти", "2.5–3.5 тонн, тэвш 4.3 × 2 м"),
  T("kran", "Крантай машин", "2–5 тонны крантай, өөрөө ачиж буулгана"),
  T("tonn5", "5 тонн", "4.5–5 тонн, тэвш 6.3 × 2.2 м"),
  T("samosval", "Самосвал", "Элс, хайрга, барилгын хог"),
  T("shlanz", "Шланз", "15–30 тонн, хот хооронд"),
];

const metres = (a: number[], b: number[]) => Math.hypot((a[0] - b[0]) * 111_200, (a[1] - b[1]) * 74_600); // at Ulaanbaatar

type Invented = { name: string; type: string; model: string; plate: string; body?: string; insured?: boolean; status?: string; approval?: string; ratings?: number[] };
const drivers = (DRIVERS as Invented[]).flatMap((d, i) => {
  if (d.approval || d.status) return []; // waiting, blocked or busy ones are only for the local admin page
  const route: number[][] = ROUTES[i % ROUTES.length];
  const legs = route.map((from, n) => metres(from, route[(n + 1) % route.length]));
  const length = legs.reduce((sum, leg) => sum + leg, 0);
  const ratings = d.ratings ?? [];
  return [{ ...d, id: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`, route, legs, length, start: length * ((i * 0.37) % 1), speed: 7 + (i % 4), ratings }];
});
type Driver = (typeof drivers)[number];

/** Everyone drives a loop of real streets by the clock, so every server gives the same answer. */
function position(d: Driver): number[] {
  let left = (d.start + (Date.now() / 1000) * d.speed) % d.length;
  let at = 0;
  while (left > d.legs[at]) left -= d.legs[at++];
  const [from, to] = [d.route[at], d.route[(at + 1) % d.route.length]];
  const share = d.legs[at] ? left / d.legs[at] : 0;
  return [from[0] + (to[0] - from[0]) * share, from[1] + (to[1] - from[1]) * share];
}

/** The visitor's pretend job: who was called and how many seconds ago. */
async function job() {
  const [id, at] = ((await cookies()).get(COOKIE)?.value ?? "").split("_");
  const driver = drivers.find((d) => d.id === id);
  return driver && Number(at) ? { driver, id: Number(at), age: Date.now() / 1000 - Number(at) } : null;
}

export async function demoTrucks(lat: number, lng: number, type: string | null): Promise<{ trucks: Truck[]; mine: MyTruck | null; order: CustomerOrder | null }> {
  const now = await job();
  const agreed = now && now.age > ANSWER_AFTER_S && now.age < JOB_LASTS_S ? now.driver : null;
  const show = (d: Driver) => {
    const [y, x] = position(d);
    return { id: d.id, name: d.name, vehicle_type: d.type, vehicle_model: d.model, photo: null, lat: y, lng: x, distance_m: metres([lat, lng], [y, x]) };
  };
  return {
    trucks: drivers
      .filter((d) => d !== agreed && (!type || d.type === type))
      .map((d) => ({
        ...show(d),
        body: d.body ?? null,
        insured: d.insured ?? null,
        rating: d.ratings.length ? Math.round((d.ratings.reduce((a, b) => a + b, 0) / d.ratings.length) * 10) / 10 : null,
        ratings: d.ratings.length,
      }))
      .filter((t) => t.distance_m < 50_000)
      .sort((a, b) => a.distance_m - b.distance_m),
    mine: agreed && { ...show(agreed), phone: "", plate: "жишээ" },
    order: await order(),
  };
}

/** Every invented driver on the map is free, except the one the visitor agreed with. */
export async function demoKnown(ids: string[], lat: number, lng: number): Promise<{ known: string[]; free: Truck[] }> {
  const { trucks } = await demoTrucks(lat, lng, null);
  return { known: drivers.filter((d) => ids.includes(d.id)).map((d) => d.id), free: trucks.filter((t) => ids.includes(t.id)) };
}

export const demoAds = (): Ad[] =>
  (ADS as (Omit<Ad, "id" | "load_date"> & { days: number; name: string })[]).map(({ days, name: _, ...ad }, id) => ({ ...ad, id, load_date: dayFromNow(days) }));

/** A pretend call: there is no number to give. */
export async function demoCall(id: string): Promise<boolean> {
  if (!drivers.some((d) => d.id === id)) return false;
  (await cookies()).set(COOKIE, `${id}_${Math.floor(Date.now() / 1000)}`, { httpOnly: true, sameSite: "lax", maxAge: 60 * 60, path: "/" });
  return true;
}

type Place = { lat: number; lng: number; label: string };
type Left = { type: string; from: Place; to: Place; helpers: number; cargo: string; distance: number; price_from: number | null; price_to: number | null };
type Kept = Omit<CustomerOrder, "state" | "drivers" | "driver"> & { by: string };

/** Keeps the order in the visitor's cookie. The driver who will take it is chosen now; their job starts when they do. */
export async function demoOrder({ type, from, to, helpers, distance, price_from, price_to }: Left): Promise<void> {
  const now = Math.floor(Date.now() / 1000);
  const away = (d: Driver) => metres([from.lat, from.lng], position(d));
  const by = drivers.filter((d) => d.type === type).sort((a, b) => away(a) - away(b))[0]?.id ?? "";
  // Short labels, because a browser refuses a cookie over 4 KB and Cyrillic grows ninefold in one.
  const kept: Kept = {
    id: now, vehicle_type: type, from_label: from.label.slice(0, 60), to_label: to.label.slice(0, 60), distance_m: distance, price_from, price_to, helpers, by,
  };
  const jar = await cookies();
  const options = { httpOnly: true, sameSite: "lax", maxAge: 60 * 60, path: "/" } as const;
  jar.set(ORDER_COOKIE, JSON.stringify(kept), options);
  if (by) jar.set(COOKIE, `${by}_${now + TAKEN_AFTER_S}`, options);
}

export async function demoCancelOrder(): Promise<void> {
  const jar = await cookies();
  jar.delete(ORDER_COOKIE);
  jar.delete(COOKIE);
}

/** Open, then held by a driver, then agreed: from there on it is the pretend job. */
async function order(): Promise<CustomerOrder | null> {
  let kept: Kept;
  try {
    kept = JSON.parse((await cookies()).get(ORDER_COOKIE)?.value ?? "");
  } catch {
    return null;
  }
  const { by, ...rest } = kept;
  const age = Date.now() / 1000 - rest.id;
  const driver = drivers.find((d) => d.id === by);
  if (driver && age > TAKEN_AFTER_S + ANSWER_AFTER_S) return null;
  const held = driver && age > TAKEN_AFTER_S ? driver : null;
  return {
    ...rest,
    state: held ? "held" : "open",
    drivers: drivers.filter((d) => d.type === rest.vehicle_type).length,
    driver: held && { name: held.name, phone: "", plate: "жишээ", vehicle_model: held.model },
  };
}

export async function demoJobToRate(): Promise<Job | null> {
  const last = await job();
  return last && last.age > JOB_LASTS_S ? { id: last.id, name: last.driver.name, vehicle_type: last.driver.type } : null;
}

export async function demoRated(): Promise<void> {
  (await cookies()).delete(COOKIE);
}
