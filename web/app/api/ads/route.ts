import { CAPITAL, PLACES } from "@/lib/ads";
import { demoAds } from "@/lib/demo";
import { db, dbFail, fail, requestUser } from "@/lib/server";
import { ONLINE_DEMO } from "@/lib/types";

/** Everyone's open ads, and the signed-in person's own ones. */
export async function GET(request: Request) {
  if (ONLINE_DEMO) return Response.json({ ads: demoAds(), mine: [] });
  const user = await requestUser(request);
  const [ads, mine] = await Promise.all([db().rpc("public_ads"), user ? db().rpc("my_ads", { p_user: user.id }) : null]);
  const error = ads.error ?? mine?.error;
  return error ? dbFail(error) : Response.json({ ads: ads.data, mine: mine?.data ?? [] });
}

const text = (value: unknown, min: number, max: number) => {
  const trimmed = typeof value === "string" ? value.trim() : "";
  return trimmed.length >= min && trimmed.length <= max ? trimmed : null;
};

export async function POST(request: Request) {
  if (ONLINE_DEMO) return fail("not_available", 409);
  const user = await requestUser(request);
  if (!user) return fail("unauthorized", 401);

  const body = await request.json().catch(() => null);
  const name = text(body?.name, 2, 60);
  const cargo = text(body?.cargo, 3, 300);
  const [fromDetail, toDetail] = [text(body?.from_detail, 0, 80), text(body?.to_detail, 0, 80)];
  const places = [body?.from_place, body?.to_place];
  const price = body?.price ?? null;
  const type = body?.vehicle_type || null;
  if (
    !name || !cargo || fromDetail === null || toDetail === null ||
    !places.every((p) => PLACES.includes(p)) || places.every((p) => p === CAPITAL) || // inside the city there are orders for that
    !/^\d{4}-\d\d-\d\d$/.test(String(body.load_date)) || Number.isNaN(Date.parse(body.load_date)) ||
    (price !== null && !(Number.isInteger(price) && price >= 1000 && price <= 100_000_000)) ||
    (type !== null && typeof type !== "string")
  )
    return fail("bad_request", 400);

  const { error } = await db().rpc("post_ad", {
    p_user: user.id, p_name: name, p_from_place: places[0], p_from_detail: fromDetail, p_to_place: places[1], p_to_detail: toDetail,
    p_load_date: body.load_date, p_cargo: cargo, p_vehicle_type: type, p_price: price,
  });
  return error ? dbFail(error) : Response.json({ ok: true });
}
