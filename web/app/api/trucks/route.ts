import { db, dbFail, fail, photoUrl } from "@/lib/server";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const lat = Number(params.get("lat") ?? NaN);
  const lng = Number(params.get("lng") ?? NaN);
  if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180)) return fail("bad_position", 400);

  const { data, error } = await db().rpc("nearby_trucks", {
    p_lat: lat,
    p_lng: lng,
    p_type: params.get("type") || null,
  });
  if (error) return dbFail(error);
  return Response.json(
    data.map(({ photo_path, ...truck }: { photo_path: string | null }) => ({ ...truck, photo: photoUrl(photo_path) })),
  );
}
