import { demoCall } from "@/lib/demo";
import { caller, db, dbFail, fail, isUuid } from "@/lib/server";
import { ONLINE_DEMO } from "@/lib/types";

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  if (!isUuid(body?.driver)) return fail("bad_request", 400);
  if (ONLINE_DEMO) return (await demoCall(body.driver)) ? Response.json({ phone: "", plate: "" }) : fail("not_available", 409);

  const who = await caller();
  const { data, error } = await db()
    .rpc("reveal_phone", { p_driver: body.driver, p_caller_hash: who.caller, p_ip_hash: who.ip })
    .single();
  return error ? dbFail(error) : Response.json(data);
}
