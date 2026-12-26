import { db, dbFail, requireAdmin } from "@/lib/server";

export async function GET(request: Request) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  const { data, error } = await db().rpc("admin_summary").single();
  return error ? dbFail(error) : Response.json(data);
}
