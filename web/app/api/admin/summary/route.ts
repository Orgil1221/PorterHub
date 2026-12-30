import { db, dbFail, requireAdmin } from "@/lib/server";

export async function GET(request: Request) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  const [totals, waiting] = await Promise.all([
    db().rpc("admin_summary").single<object>(),
    db().from("driver_documents").select("driver_id").eq("state", "pending").limit(500),
  ]);
  const error = totals.error ?? waiting.error;
  return error ? dbFail(error) : Response.json({ ...totals.data, documents: waiting.data?.length });
}
