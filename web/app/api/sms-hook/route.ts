import { createHmac, timingSafeEqual } from "node:crypto";
import { fail } from "@/lib/server";

const MAX_AGE_SECONDS = 5 * 60;

/** Supabase signs its requests the "Standard Webhooks" way: https://www.standardwebhooks.com */
function signedBySupabase(headers: Headers, body: string, secret: string): boolean {
  const id = headers.get("webhook-id");
  const timestamp = headers.get("webhook-timestamp");
  if (!id || !timestamp || !(Math.abs(Date.now() / 1000 - Number(timestamp)) < MAX_AGE_SECONDS)) return false;
  const key = Buffer.from(secret.replace(/^v1,whsec_/, ""), "base64");
  const expected = createHmac("sha256", key).update(`${id}.${timestamp}.${body}`).digest();
  return (headers.get("webhook-signature") ?? "").split(" ").some((part) => {
    const given = Buffer.from(part.replace(/^v1,/, ""), "base64");
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
}

/** Supabase Auth calls this to deliver a sign-in code through a Mongolian SMS provider. */
export async function POST(request: Request) {
  const { SMS_HOOK_SECRET: secret, SMS_URL: template, SMS_SUCCESS: success } = process.env;
  if (!secret || !template) {
    console.error("SMS_HOOK_SECRET and SMS_URL must be set");
    return fail("not_configured", 500);
  }
  const body = await request.text();
  if (!signedBySupabase(request.headers, body, secret)) return fail("unauthorized", 401);

  const { user, sms } = JSON.parse(body);
  // Only Mongolian numbers, so nobody can run up a bill with messages abroad.
  const phone = /^\+?976(\d{8})$/.exec(user?.phone ?? "")?.[1];
  if (!phone) return fail("unsupported_country", 400);

  const text = `TeeverHub code: ${sms.otp}`; // Latin letters keep it to one cheap SMS.
  const url = template.replace("{phone}", phone).replace("{text}", encodeURIComponent(text));
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
    const answer = await res.text();
    if (res.ok && (!success || answer.includes(success))) return Response.json({});
    console.error("SMS provider refused", res.status, answer.slice(0, 200));
  } catch (error) {
    // The address holds the provider key, so only the kind of failure is logged.
    console.error("SMS provider unreachable", (error as Error).name);
  }
  return fail("sms_failed", 502);
}
