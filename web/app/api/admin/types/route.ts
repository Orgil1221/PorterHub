import { db, dbFail, fail, requireAdmin } from "@/lib/server";

export async function GET(request: Request) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  const { data, error } = await db().from("vehicle_types").select("code, name, description, active, price_from, price_to").order("sort");
  return error ? dbFail(error) : Response.json(data);
}

/** An empty price is null; anything but a whole, sensible amount is undefined. */
const amount = (v: unknown) => (v === null || v === "" || v === undefined ? null : Number.isInteger(Number(v)) && Number(v) >= 0 && Number(v) <= 1e8 ? Number(v) : undefined);

/** Without a code, adds a type at the end of the list. Types are hidden rather than deleted: drivers refer to them. */
export async function POST(request: Request) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  const body = await request.json().catch(() => null);
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  const description = typeof body?.description === "string" ? body.description.trim() : "";
  if (!name || name.length > 40 || description.length > 80 || typeof body?.active !== "boolean") return fail("bad_request", 400);
  // One price alone stands for both ends.
  const [low, high] = [amount(body.price_from), amount(body.price_to)];
  if (low === undefined || high === undefined) return fail("bad_request", 400);
  const [price_from, price_to] = [low ?? high, high ?? low];
  if (price_from !== null && price_to !== null && price_from > price_to) return fail("bad_request", 400);

  const { error } =
    typeof body.code === "string"
      ? await db().from("vehicle_types").update({ name, description, active: body.active, price_from, price_to }).eq("code", body.code)
      : await db()
          .from("vehicle_types")
          .insert({ code: `t${Date.now().toString(36)}`, name, description, active: body.active, price_from, price_to, sort: Math.floor(Date.now() / 1000) });
  return error ? dbFail(error) : Response.json({ ok: true });
}
