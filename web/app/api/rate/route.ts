import { demoJobToRate, demoRated } from "@/lib/demo";
import { caller, db, dbFail, fail } from "@/lib/server";
import { ONLINE_DEMO } from "@/lib/types";

export async function GET() {
  if (ONLINE_DEMO) return Response.json(await demoJobToRate());
  const who = await caller();
  const { data, error } = await db().rpc("job_to_rate", { p_caller_hash: who.caller }).maybeSingle();
  return error ? dbFail(error) : Response.json(data);
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  if (!Number.isInteger(body?.job) || ![1, 2, 3, 4, 5].includes(body?.rating)) return fail("bad_request", 400);
  if (ONLINE_DEMO) {
    await demoRated();
    return Response.json({ ok: true });
  }

  const who = await caller();
  const { error } = await db().rpc("rate_job", { p_call: body.job, p_caller_hash: who.caller, p_rating: body.rating });
  return error ? dbFail(error) : Response.json({ ok: true });
}
