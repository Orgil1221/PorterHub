import "server-only";
import { createHmac, randomUUID } from "node:crypto";
import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";
import { cookies, headers } from "next/headers";

let client: SupabaseClient | undefined;

/** Full-access database client. Server only: the secret key must never reach a browser. */
export function db(): SupabaseClient {
  if (!client) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SECRET_KEY;
    if (!url || !key) throw new Error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY must be set");
    client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  }
  return client;
}

function hash(value: string): string {
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!secret) throw new Error("SUPABASE_SECRET_KEY must be set");
  return createHmac("sha256", secret).update(value).digest("hex").slice(0, 32);
}

/** Identifies a customer without an account: a random cookie, plus the network it came from. */
export async function caller(): Promise<{ caller: string; ip: string }> {
  const jar = await cookies();
  let id = jar.get("caller")?.value;
  if (!id) {
    id = randomUUID();
    jar.set("caller", id, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 60 * 60 * 24 * 365,
      path: "/",
    });
  }
  // Vercel overwrites this header, so a visitor cannot forge it there. Another host must do the same.
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
  return { caller: hash(id), ip: hash(ip) };
}

export function photoUrl(path: string | null): string | null {
  return path ? db().storage.from("truck-photos").getPublicUrl(path).data.publicUrl : null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

export const fail = (error: string, status: number) => Response.json({ error }, { status });

/** Maps errors raised on purpose by the database functions to a status; logs everything else. */
export function dbFail(error: { message: string; code?: string }): Response {
  const known: Record<string, number> = { not_available: 409, rate_limited: 429, call_first: 403, job_not_found: 404, phone_not_verified: 403, too_many_ads: 429, bad_date: 400, order_exists: 409, documents_changed: 409, note_required: 400 };
  const status = known[error.message];
  if (status) return fail(error.message, status);
  console.error(error);
  // Classes 22 and 23: a value the database cannot accept, such as 31 February or an unknown truck type.
  if (/^2[23]/.test(error.code ?? "")) return fail("bad_request", 400);
  return fail("server_error", 500);
}

/** The signed-in person who sent the request, if any. */
export async function requestUser(request: Request): Promise<User | null> {
  const token = request.headers.get("authorization")?.replace(/^Bearer /, "");
  if (!token) return null;
  return (await db().auth.getUser(token)).data.user;
}

/** Returns an error response unless the request carries an admin's session. */
export async function requireAdmin(request: Request): Promise<Response | null> {
  const user = await requestUser(request);
  if (!user) return fail("unauthorized", 401);
  const admin = await db().from("admins").select("user_id").eq("user_id", user.id).maybeSingle();
  if (admin.error) return dbFail(admin.error);
  return admin.data ? null : fail("forbidden", 403);
}
