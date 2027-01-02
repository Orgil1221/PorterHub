import { demoKnown } from "@/lib/demo";
import { db, dbFail, fail, isUuid, photoUrl } from "@/lib/server";
import { KNOWN_LIMIT } from "@/lib/known";
import { ONLINE_DEMO, type Truck } from "@/lib/types";

/** Of the drivers a browser remembers: which are still with TeeverHub, and which of those are free now. */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const lat = Number(params.get("lat") ?? NaN);
  const lng = Number(params.get("lng") ?? NaN);
  const ids = (params.get("ids") ?? "").split(",");
  if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180) || ids.length > KNOWN_LIMIT || !ids.every(isUuid)) return fail("bad_request", 400);
  if (ONLINE_DEMO) return Response.json(await demoKnown(ids, lat, lng));

  const { data, error } = await db().rpc("known_trucks", { p_ids: ids, p_lat: lat, p_lng: lng });
  if (error) return dbFail(error);
  const rows: (Truck & { photo_path: string | null })[] = data;
  return Response.json({
    known: rows.map((t) => t.id),
    free: rows.filter((t) => t.lat !== null).map(({ photo_path, ...truck }) => ({ ...truck, photo: photoUrl(photo_path) })),
  });
}
