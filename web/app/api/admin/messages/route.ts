import { db, dbFail, fail, requireAdmin } from "@/lib/server";
import type { AdminMessage } from "@/lib/types";

const VOICE = "voice-messages";
const LINK_LASTS_S = 60 * 60;

type Row = Omit<AdminMessage, "audio"> & { audio_path: string | null };

export async function GET(request: Request) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  const { data, error } = await db().rpc("reported_messages");
  if (error) return dbFail(error);

  const rows = data as Row[];
  const paths = rows.flatMap((m) => m.audio_path ?? []);
  const links = paths.length ? await db().storage.from(VOICE).createSignedUrls(paths, LINK_LASTS_S) : { data: [], error: null };
  if (links.error) return dbFail(links.error);
  const messages: AdminMessage[] = rows.map(({ audio_path, ...m }) => ({
    ...m, audio: audio_path && (links.data.find((l) => l.path === audio_path)?.signedUrl || null),
  }));
  return Response.json(messages, { headers: { "cache-control": "no-store" } });
}

export async function POST(request: Request) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  const body = await request.json().catch(() => null);
  if (!Number.isInteger(body?.message) || typeof body?.remove !== "boolean") return fail("bad_request", 400);

  if (!body.remove) {
    const { error } = await db()
      .from("message_reports")
      .update({ resolved_at: new Date().toISOString() })
      .eq("message_id", body.message);
    return error ? dbFail(error) : Response.json({ ok: true });
  }
  const { data, error } = await db().from("messages").delete().eq("id", body.message).select("audio_path");
  if (error) return dbFail(error);
  const path: string | null = data[0]?.audio_path ?? null;
  if (path) {
    const removed = await db().storage.from(VOICE).remove([path]);
    // Without its message nobody can open the recording any more, so the admin has nothing left to do.
    if (removed.error) console.error("voice file not removed", path, removed.error.message);
  }
  return Response.json({ ok: true });
}
