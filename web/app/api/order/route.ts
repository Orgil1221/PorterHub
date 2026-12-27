import { demoCancelOrder, demoOrder, DEMO_TYPES } from "@/lib/demo";
import { checkedMetres, estimate, MAX_HELPERS } from "@/lib/price";
import { caller, db, dbFail, fail } from "@/lib/server";
import { ONLINE_DEMO, type VehicleType } from "@/lib/types";

const place = (value: unknown) => {
  const { lat, lng, label } = (value ?? {}) as Record<string, unknown>;
  if (typeof lat !== "number" || typeof lng !== "number" || !(Math.abs(lat) <= 90 && Math.abs(lng) <= 180)) return null;
  return { lat, lng, label: typeof label === "string" ? label.trim().slice(0, 160) : "" };
};

/** Leaves an order for the drivers nearby. The estimate is worked out here, so a visitor cannot send another one. */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const from = place(body?.from);
  const to = place(body?.to);
  const cargo = typeof body?.cargo === "string" ? body.cargo.trim() : "";
  const { type, helpers, phone } = body ?? {};
  if (!from || !to || cargo.length > 300 || typeof type !== "string" || !/^\d{8}$/.test(phone)) return fail("bad_request", 400);
  if (!Number.isInteger(helpers) || helpers < 0 || helpers > MAX_HELPERS) return fail("bad_request", 400);

  let known: VehicleType | null | undefined;
  if (ONLINE_DEMO) known = DEMO_TYPES.find((t) => t.code === type);
  else {
    const found = await db().from("vehicle_types").select("code, name, description, active, price_from, price_to").eq("code", type).maybeSingle();
    if (found.error) return dbFail(found.error);
    known = found.data;
  }
  if (!known?.active) return fail("bad_request", 400);
  const price = estimate(known, helpers);
  const distance = checkedMetres(body.distance, from, to);

  if (ONLINE_DEMO) {
    await demoOrder({ type, from, to, helpers, cargo, distance, ...price });
    return Response.json({ ok: true });
  }
  const who = await caller();
  const { error } = await db().rpc("create_order", {
    p_caller_hash: who.caller,
    p_ip_hash: who.ip,
    p_type: type,
    p_from_lat: from.lat,
    p_from_lng: from.lng,
    p_from_label: from.label,
    p_to_lat: to.lat,
    p_to_lng: to.lng,
    p_to_label: to.label,
    p_distance_m: distance,
    p_price_from: price.price_from,
    p_price_to: price.price_to,
    p_helpers: helpers,
    p_cargo: cargo,
    p_phone: phone,
  });
  return error ? dbFail(error) : Response.json({ ok: true });
}

export async function DELETE() {
  if (ONLINE_DEMO) {
    await demoCancelOrder();
    return Response.json({ ok: true });
  }
  const who = await caller();
  const { error } = await db().rpc("cancel_order", { p_caller_hash: who.caller });
  return error ? dbFail(error) : Response.json({ ok: true });
}
