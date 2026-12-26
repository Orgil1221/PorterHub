import { caller, db, dbFail, fail, isUuid } from "@/lib/server";

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const reason = typeof body?.reason === "string" ? body.reason.trim() : "";
  if (!isUuid(body?.driver) || reason.length < 3 || reason.length > 500) return fail("bad_request", 400);

  const who = await caller();
  const { error } = await db().rpc("report_driver", {
    p_driver: body.driver,
    p_caller_hash: who.caller,
    p_reason: reason,
  });
  return error ? dbFail(error) : Response.json({ ok: true });
}
