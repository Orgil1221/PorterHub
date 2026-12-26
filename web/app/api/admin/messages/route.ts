import { db, dbFail, fail, requireAdmin } from "@/lib/server";

export async function GET(request: Request) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  const { data, error } = await db().rpc("reported_messages");
  return error ? dbFail(error) : Response.json(data);
}

export async function POST(request: Request) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  const body = await request.json().catch(() => null);
  if (!Number.isInteger(body?.message) || typeof body?.remove !== "boolean") return fail("bad_request", 400);

  const { error } = body.remove
    ? await db().from("messages").delete().eq("id", body.message)
    : await db()
        .from("message_reports")
        .update({ resolved_at: new Date().toISOString() })
        .eq("message_id", body.message);
  return error ? dbFail(error) : Response.json({ ok: true });
}
