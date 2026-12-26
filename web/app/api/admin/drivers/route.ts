import { db, dbFail, fail, isUuid, photoUrl, requireAdmin } from "@/lib/server";

const APPROVALS = ["pending", "approved", "rejected", "blocked"];

export async function GET(request: Request) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  const approval = new URL(request.url).searchParams.get("approval") ?? "pending";
  if (!APPROVALS.includes(approval)) return fail("bad_request", 400);

  const { data, error } = await db()
    .from("drivers")
    .select("id, name, phone, vehicle_type, vehicle_model, plate, photo_path, approval, status, created_at")
    .eq("approval", approval)
    .order("created_at", { ascending: false })
    .limit(500);
  if (error) return dbFail(error);
  return Response.json(data.map(({ photo_path, ...driver }) => ({ ...driver, photo: photoUrl(photo_path) })));
}

export async function POST(request: Request) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  const body = await request.json().catch(() => null);
  if (!isUuid(body?.driver) || !APPROVALS.includes(body?.approval)) return fail("bad_request", 400);

  const { error } = await db().rpc("set_approval", { p_driver: body.driver, p_approval: body.approval });
  return error ? dbFail(error) : Response.json({ ok: true });
}
