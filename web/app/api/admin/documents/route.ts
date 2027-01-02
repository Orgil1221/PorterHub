import { db, dbFail, fail, isUuid, requireAdmin } from "@/lib/server";
import type { AdminDocuments } from "@/lib/types";

const BUCKET = "driver-documents";
const LINK_LASTS_S = 15 * 60;

type Row = Pick<AdminDocuments, "submitted_at" | "driver"> & { license_path: string; certificate_path: string };

/** Documents waiting for a check, longest waiting first. */
export async function GET(request: Request) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  const { data, error } = await db()
    .from("driver_documents")
    .select("submitted_at, license_path, certificate_path, driver:drivers(id, name, phone, vehicle_type, vehicle_model, plate, approval)")
    .eq("state", "pending")
    .order("submitted_at")
    .limit(50)
    .overrideTypes<Row[], { merge: false }>();
  if (error) return dbFail(error);
  if (!data.length) return Response.json([]);

  const links = await db().storage.from(BUCKET).createSignedUrls(data.flatMap((d) => [d.license_path, d.certificate_path]), LINK_LASTS_S);
  if (links.error) return dbFail(links.error);
  const link = (path: string) => links.data.find((l) => l.path === path)?.signedUrl || null;
  const waiting: AdminDocuments[] = data.map((d) => ({
    submitted_at: d.submitted_at, driver: d.driver, license: link(d.license_path), certificate: link(d.certificate_path),
  }));
  return Response.json(waiting, { headers: { "cache-control": "no-store" } });
}

/** Records the decision, then deletes the photos. If deleting fails the admin sees an error, and trying again is safe. */
export async function POST(request: Request) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  const body = await request.json().catch(() => null);
  if (!isUuid(body?.driver) || typeof body.submitted_at !== "string" || typeof body.verified !== "boolean") return fail("bad_request", 400);
  const note = typeof body.note === "string" ? body.note.slice(0, 300) : null;

  const papers = await db().from("driver_documents").select("license_path, certificate_path").eq("driver_id", body.driver).maybeSingle();
  if (papers.error) return dbFail(papers.error);
  if (!papers.data) return fail("documents_changed", 409);
  const { error } = await db().rpc("review_documents", {
    p_driver: body.driver, p_submitted: body.submitted_at, p_verified: body.verified, p_note: note,
  });
  if (error) return dbFail(error);
  const removed = await db().storage.from(BUCKET).remove([papers.data.license_path, papers.data.certificate_path]);
  return removed.error ? dbFail(removed.error) : Response.json({ ok: true });
}
