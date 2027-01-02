// Checks the website's own endpoints against a whole running Supabase: orders, calls, cargo ads, SMS and the admin.
//   supabase start && eval "$(supabase status -o env)" && (cd web && npm run build) && node web/tests/site.mjs
// The build needs NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY; any values will do here.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHmac, randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";

const { API_URL, ANON_KEY, SERVICE_ROLE_KEY } = process.env;
const options = { auth: { persistSession: false } };
const admin = createClient(API_URL, SERVICE_ROLE_KEY, options);
const SITE = "http://127.0.0.1:3111";
const hookKey = randomBytes(24);

const texts = []; // what the SMS provider was asked to send
const provider = createServer((request, response) => {
  texts.push(new URL(request.url, SITE).searchParams);
  response.end("success");
}).listen(3112, "127.0.0.1");

const site = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", "3111"], {
  cwd: fileURLToPath(new URL("..", import.meta.url)),
  stdio: ["ignore", "ignore", "inherit"],
  env: {
    ...process.env, NEXT_PUBLIC_SUPABASE_URL: API_URL, SUPABASE_SECRET_KEY: SERVICE_ROLE_KEY,
    SMS_HOOK_SECRET: `v1,whsec_${hookKey.toString("base64")}`, SMS_URL: "http://127.0.0.1:3112/?to={phone}&text={text}", SMS_SUCCESS: "success",
  },
});
process.on("exit", () => site.kill());
for (let i = 0; !(await fetch(SITE).then(() => true, () => false)); i++) {
  assert.ok(i < 60, "the website starts");
  await new Promise((r) => setTimeout(r, 500));
}

/** A browser: it keeps the cookie that tells customers apart. */
function browser(token) {
  let cookie = "";
  return async (method, path, body) => {
    const response = await fetch(`${SITE}/api/${path}`, {
      method,
      headers: { "content-type": "application/json", cookie, ...(token && { authorization: `Bearer ${token}` }) },
      body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
    });
    cookie = response.headers.getSetCookie().find((c) => c.startsWith("caller="))?.split(";")[0] ?? cookie;
    return { status: response.status, body: await response.json() };
  };
}
async function signIn(phone) {
  const client = createClient(API_URL, ANON_KEY, options);
  assert.ifError((await client.auth.signInWithOtp({ phone })).error);
  const { data, error } = await client.auth.verifyOtp({ phone, token: "123456", type: "sms" });
  assert.ifError(error);
  return { client, id: data.user.id, token: data.session.access_token };
}
const ok = (answer) => (assert.ifError(answer.error), answer.data);

// A free driver near the centre.
const driver = await signIn("+97699000002");
ok(await driver.client.rpc("save_profile", {
  p_name: "Дорж", p_vehicle_type: "porter", p_vehicle_model: "Hyundai", p_plate: "1234УБА", p_photo_path: null, p_consent_version: "test", p_body: "box", p_insured: true,
}));

// The admin page: only for people in the admins table.
const login = { email: "admin@example.com", password: "password-123" };
ok(await admin.auth.admin.createUser({ ...login, email_confirm: true }));
const signedIn = ok(await createClient(API_URL, ANON_KEY, options).auth.signInWithPassword(login));
const boss = browser(signedIn.session.access_token);
assert.equal((await browser()("GET", "admin/drivers")).status, 401);
assert.equal((await boss("GET", "admin/drivers")).status, 403, "an account alone is not enough");
ok(await admin.from("admins").insert({ user_id: signedIn.user.id }));
const waiting = await boss("GET", "admin/drivers?approval=pending");
assert.ok(waiting.body.some((d) => d.id === driver.id && d.body === "box"), "the admin sees who is waiting");
assert.equal((await boss("POST", "admin/drivers", { driver: driver.id, approval: "approved" })).status, 200);
assert.equal((await boss("GET", "admin/summary")).body.approved >= 1, true);
for (const page of ["types", "reports", "messages", "ads"]) assert.equal((await boss("GET", `admin/${page}`)).status, 200, page);

// A reported voice message: the admin plays it, and removing it removes the file.
const recording = `${driver.id}/voice.m4a`;
const voices = admin.storage.from("voice-messages");
ok(await driver.client.storage.from("voice-messages").upload(recording, new Uint8Array([1, 2, 3]), { contentType: "audio/mp4" }));
const spoken = ok(await driver.client.from("messages").insert({ driver_id: driver.id, body: "", audio_path: recording, audio_seconds: 2 }).select("id").single());
ok(await driver.client.rpc("report_message", { p_message: spoken.id }));
const reported = (await boss("GET", "admin/messages")).body.find((m) => m.id === spoken.id);
assert.equal((await fetch(reported.audio)).status, 200, "the admin can listen");
assert.equal((await boss("POST", "admin/messages", { message: spoken.id, remove: true })).status, 200);
assert.equal(ok(await voices.list(driver.id)).length, 0, "the recording is gone");
assert.ok(!(await boss("GET", "admin/messages")).body.some((m) => m.id === spoken.id), "and the message");

ok(await driver.client.rpc("set_status", { p_status: "free" }));
ok(await driver.client.rpc("update_location", { p_lat: 47.9185, p_lng: 106.9176 }));

// Finding a truck and calling its driver.
const customer = browser();
const here = "trucks?lat=47.9185&lng=106.9176";
const seen = (await customer("GET", here)).body.trucks.find((t) => t.id === driver.id);
assert.ok(seen && seen.insured && !("phone" in seen) && !("plate" in seen), "trucks are listed without numbers");
assert.equal((await customer("GET", "trucks?lat=x")).status, 400);
assert.deepEqual((await customer("POST", "call", { driver: driver.id })).body, { phone: "+97699000002", plate: "1234УБА" });
assert.equal((await customer("POST", "report", { driver: driver.id, reason: "Ирээгүй" })).status, 200);
assert.equal((await browser()("POST", "report", { driver: driver.id, reason: "Ирээгүй" })).status, 403, "only callers complain");

// An order, from the customer to the driver and back.
const order = { type: "porter", from: { lat: 47.9185, lng: 106.9176, label: "Төв талбай" }, to: { lat: 47.87, lng: 106.82, label: "Яармаг" }, helpers: 1, cargo: "Буйдан", phone: "88112233" };
for (const bad of [{ type: "rocket" }, { phone: "1" }, { helpers: 9 }, { from: null }, { cargo: "\u0000" }]) {
  assert.equal((await customer("POST", "order", { ...order, ...bad })).status, 400, JSON.stringify(bad));
}
assert.equal((await customer("POST", "order", "not json")).status, 400);
assert.equal((await customer("POST", "order", order)).status, 200);
assert.equal((await customer("POST", "order", order)).body.error, "order_exists");
assert.deepEqual((({ state, price_from, drivers }) => ({ state, price_from, drivers }))((await customer("GET", here)).body.order), { state: "open", price_from: 150000, drivers: 1 });
assert.equal((await browser()("GET", here)).body.order, null, "nobody else sees it");
const [open] = ok(await driver.client.rpc("open_orders"));
assert.ok(open.to_label === "Яармаг" && !("phone" in open));
ok(await driver.client.rpc("take_order", { p_order: open.id }));
assert.equal((await customer("GET", here)).body.order.driver.phone, "+97699000002");
const [mine] = ok(await driver.client.rpc("my_order"));
assert.equal(mine.phone, "88112233");
ok(await driver.client.rpc("answer_call", { p_call: mine.call_id, p_agreed: true, p_price: 150000 }));
const after = (await customer("GET", here)).body;
assert.ok(after.order === null && after.mine.id === driver.id, "the customer follows the truck");

// Rating comes an hour after agreeing.
assert.equal((await customer("GET", "rate")).body, null);
ok(await admin.from("calls").update({ answered_at: new Date(Date.now() - 2 * 3600_000).toISOString() }).eq("id", mine.call_id));
const job = (await customer("GET", "rate")).body;
assert.equal((await customer("POST", "rate", { job: job.id, rating: 5 })).status, 200);
assert.equal((await customer("POST", "rate", { job: job.id, rating: 5 })).status, 404, "once");

// Cancelling.
const second = browser();
assert.equal((await second("POST", "order", order)).status, 200);
assert.equal((await second("DELETE", "order")).status, 200);
assert.equal((await second("GET", here)).body.order, null);

// Cargo ads need a verified phone; everyone reads them, without the number.
const poster = await signIn("+97699000003");
const posting = browser(poster.token);
const day = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
const ad = { name: "Бат", cargo: "Тавилга", from_place: "Улаанбаатар", from_detail: "", to_place: "Дархан-Уул", to_detail: "", load_date: day, vehicle_type: "porter", price: 300000 };
assert.equal((await browser()("POST", "ads", ad)).status, 401);
for (const bad of [{ load_date: "2027-02-31" }, { load_date: "2020-01-01" }, { vehicle_type: "rocket" }, { to_place: "Улаанбаатар" }, { price: 5 }]) {
  assert.equal((await posting("POST", "ads", { ...ad, ...bad })).status, 400, JSON.stringify(bad));
}
assert.equal((await posting("POST", "ads", ad)).status, 200);
const everyone = (await browser()("GET", "ads")).body;
assert.ok(everyone.ads.length === 1 && !JSON.stringify(everyone).includes("99000003") && !everyone.mine.length);
const [own] = (await posting("GET", "ads")).body.mine;
assert.equal(ok(await driver.client.rpc("call_ad", { p_ad: own.id })), "+97699000003");
assert.equal((await posting("POST", "ads/close", { ad: own.id })).status, 200);
assert.equal((await browser()("GET", "ads")).body.ads.length, 0);

// Supabase's request to send a code: only when signed, only to Mongolia.
async function hook(phone, key = hookKey) {
  const body = JSON.stringify({ user: { phone }, sms: { otp: "424242" } });
  const time = String(Math.floor(Date.now() / 1000));
  const signature = createHmac("sha256", key).update(`id.${time}.${body}`).digest("base64");
  const headers = { "webhook-id": "id", "webhook-timestamp": time, "webhook-signature": `v1,${signature}` };
  return (await fetch(`${SITE}/api/sms-hook`, { method: "POST", headers, body })).status;
}
assert.equal(await hook("97699112233"), 200);
assert.equal(await hook("97699112233", randomBytes(24)), 401);
assert.equal(await hook("14155552671"), 400);
assert.deepEqual(texts.map((t) => [t.get("to"), t.get("text")]), [["99112233", "TeeverHub code: 424242"]]);

console.log("The website's endpoints work.");
provider.close();
process.exit(0);
