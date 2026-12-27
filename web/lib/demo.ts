// The website without a database, for showing it online before real drivers join: NEXT_PUBLIC_ONLINE_DEMO=1.
// Drivers are invented and have no phone number. Nothing is stored but a cookie with the visitor's own pretend job.
import "server-only";
import { cookies } from "next/headers";
import { ADS, DRIVERS } from "@/demo/data.mjs";
import ROUTES from "@/demo/routes.json";
import { dayFromNow } from "./ads";
import type { Ad, Job, MyTruck, Truck, VehicleType } from "./types";

const ANSWER_AFTER_S = 20; // a called driver "agrees" after this long
const JOB_LASTS_S = 200; // and is free again this long after the call
const COOKIE = "demo-job";

const T = (code: string, name: string, description: string): VehicleType => ({ code, name, description, active: true });
/** As in supabase/migrations. */
export const DEMO_TYPES = [
  T("porter", "Портер", "1 тонн хүртэл, тэвш 2.9 × 1.6 м"),
  T("bongo", "Бонго", "1 тонн хүртэл, тэвш 2.9 × 1.6 м"),
  T("amjirgaa", "Амжиргаа", "350 кг хүртэл, тэвш 1.9 × 1.4 м"),
  T("mayati", "Маяти", "2.5–3.5 тонн, тэвш 4.3 × 2 м"),
  T("kran", "Крантай машин", "2–5 тонны крантай, өөрөө ачиж буулгана"),
  T("tonn5", "5 тонн", "4.5–5 тонн, тэвш 6.3 × 2.2 м"),
  T("samosval", "Самосвал", "Элс, хайрга, барилгын хог"),
  T("shlanz", "Шланз", "15–30 тонн, хот хооронд"),
];

const metres = (a: number[], b: number[]) => Math.hypot((a[0] - b[0]) * 111_200, (a[1] - b[1]) * 74_600); // at Ulaanbaatar

type Invented = { name: string; type: string; model: string; plate: string; status?: string; approval?: string; ratings?: number[] };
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

export async function demoTrucks(lat: number, lng: number, type: string | null): Promise<{ trucks: Truck[]; mine: MyTruck | null }> {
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
        rating: d.ratings.length ? Math.round((d.ratings.reduce((a, b) => a + b, 0) / d.ratings.length) * 10) / 10 : null,
        ratings: d.ratings.length,
      }))
      .filter((t) => t.distance_m < 50_000)
      .sort((a, b) => a.distance_m - b.distance_m),
    mine: agreed && { ...show(agreed), phone: "", plate: "жишээ" },
  };
}

export const demoAds = (): Ad[] =>
  (ADS as (Omit<Ad, "id" | "load_date"> & { days: number; name: string })[]).map(({ days, name: _, ...ad }, id) => ({ ...ad, id, load_date: dayFromNow(days) }));

/** A pretend call: there is no number to give. */
export async function demoCall(id: string): Promise<boolean> {
  if (!drivers.some((d) => d.id === id)) return false;
  (await cookies()).set(COOKIE, `${id}_${Math.floor(Date.now() / 1000)}`, { httpOnly: true, sameSite: "lax", maxAge: 60 * 60, path: "/" });
  return true;
}

export async function demoJobToRate(): Promise<Job | null> {
  const last = await job();
  return last && last.age > JOB_LASTS_S ? { id: last.id, name: last.driver.name, vehicle_type: last.driver.type } : null;
}

export async function demoRated(): Promise<void> {
  (await cookies()).delete(COOKIE);
}
