import { db, dbFail, fail, requestUser } from "@/lib/server";
import { ONLINE_DEMO } from "@/lib/types";

/** Takes down the signed-in person's own ad. */
export async function POST(request: Request) {
  if (ONLINE_DEMO) return fail("not_available", 409);
  const user = await requestUser(request);
  if (!user) return fail("unauthorized", 401);
  const body = await request.json().catch(() => null);
  if (!Number.isInteger(body?.ad)) return fail("bad_request", 400);
  const { error } = await db().rpc("close_ad", { p_user: user.id, p_ad: body.ad });
  return error ? dbFail(error) : Response.json({ ok: true });
}
