import { demoTrucks } from "@/lib/demo";
import { caller, db, dbFail, fail, photoUrl } from "@/lib/server";
import { ONLINE_DEMO } from "@/lib/types";

const withPhoto = <T extends { photo_path: string | null }>({ photo_path, ...truck }: T) => ({
  ...truck,
  photo: photoUrl(photo_path),
});

/** Free trucks nearby, and the one this customer already agreed with, if it is on the way. */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const lat = Number(params.get("lat") ?? NaN);
  const lng = Number(params.get("lng") ?? NaN);
  if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180)) return fail("bad_position", 400);
  if (ONLINE_DEMO) return Response.json(await demoTrucks(lat, lng, params.get("type")));

  const who = await caller();
  const [nearby, mine] = await Promise.all([
    db().rpc("nearby_trucks", { p_lat: lat, p_lng: lng, p_type: params.get("type") || null }),
    db().rpc("my_truck", { p_lat: lat, p_lng: lng, p_caller_hash: who.caller }),
  ]);
  const error = nearby.error ?? mine.error;
  if (error) return dbFail(error);
  return Response.json({ trucks: nearby.data.map(withPhoto), mine: mine.data.map(withPhoto)[0] ?? null });
}
