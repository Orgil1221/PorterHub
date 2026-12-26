import { db, dbFail, fail, requireAdmin } from "@/lib/server";

export async function GET(request: Request) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  const { data, error } = await db()
    .from("reports")
    .select("id, reason, created_at, driver:drivers (id, name, phone, plate, approval)")
    .is("resolved_at", null)
    .order("created_at", { ascending: false })
    .limit(200);
  return error ? dbFail(error) : Response.json(data);
}

export async function POST(request: Request) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  const body = await request.json().catch(() => null);
  if (!Number.isInteger(body?.report)) return fail("bad_request", 400);

  const { error } = await db()
    .from("reports")
    .update({ resolved_at: new Date().toISOString() })
    .eq("id", body.report);
  return error ? dbFail(error) : Response.json({ ok: true });
}
