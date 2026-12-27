import { db, dbFail, fail, requireAdmin } from "@/lib/server";

export async function GET(request: Request) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  const { data, error } = await db().rpc("admin_ads");
  return error ? dbFail(error) : Response.json(data);
}

export async function POST(request: Request) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  const body = await request.json().catch(() => null);
  if (!Number.isInteger(body?.ad)) return fail("bad_request", 400);
  const { error } = await db().rpc("remove_ad", { p_ad: body.ad });
  return error ? dbFail(error) : Response.json({ ok: true });
}
