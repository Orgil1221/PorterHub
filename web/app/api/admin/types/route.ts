import { db, dbFail, fail, requireAdmin } from "@/lib/server";

export async function GET(request: Request) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  const { data, error } = await db().from("vehicle_types").select("code, name, description, active").order("sort");
  return error ? dbFail(error) : Response.json(data);
}

/** Without a code, adds a type at the end of the list. Types are hidden rather than deleted: drivers refer to them. */
export async function POST(request: Request) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  const body = await request.json().catch(() => null);
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  const description = typeof body?.description === "string" ? body.description.trim() : "";
  if (!name || name.length > 40 || description.length > 80 || typeof body?.active !== "boolean") return fail("bad_request", 400);

  const { error } =
    typeof body.code === "string"
      ? await db().from("vehicle_types").update({ name, description, active: body.active }).eq("code", body.code)
      : await db()
          .from("vehicle_types")
          .insert({ code: `t${Date.now().toString(36)}`, name, description, active: body.active, sort: Math.floor(Date.now() / 1000) });
  return error ? dbFail(error) : Response.json({ ok: true });
}
