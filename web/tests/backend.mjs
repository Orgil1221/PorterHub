// Checks the parts that need a whole running Supabase: phone sign-in, photo uploads and live chat.
//   supabase start && eval "$(supabase status -o env)" && node web/tests/backend.mjs
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

const { API_URL, ANON_KEY, SERVICE_ROLE_KEY } = process.env;
const options = { auth: { persistSession: false } };
const admin = createClient(API_URL, SERVICE_ROLE_KEY, options);

async function driver(phone, name) {
  const client = createClient(API_URL, ANON_KEY, options);
  assert.ifError((await client.auth.signInWithOtp({ phone })).error);
  const { data, error } = await client.auth.verifyOtp({ phone, token: "123456", type: "sms" });
  assert.ifError(error);
  const saved = await client.rpc("save_profile", {
    p_name: name, p_vehicle_type: "porter", p_vehicle_model: "", p_plate: "1234УБА", p_photo_path: null, p_consent_version: "test",
  });
  assert.ifError(saved.error);
  return { client, id: data.user.id };
}

const bat = await driver("+97699000001", "Бат");
const dorj = await driver("+97699000002", "Дорж");
const pending = await driver("+97699000003", "Шинэ");
for (const { id } of [bat, dorj]) {
  assert.ifError((await admin.rpc("set_approval", { p_driver: id, p_approval: "approved" })).error);
}

const photos = (d) => d.client.storage.from("truck-photos");
const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
const upload = (d, folder) => photos(d).upload(`${folder}/1.jpg`, jpeg, { contentType: "image/jpeg" });
assert.ifError((await upload(bat, bat.id)).error);
assert.ok((await upload(bat, dorj.id)).error, "a driver cannot write into another driver's folder");
const url = photos(bat).getPublicUrl(`${bat.id}/1.jpg`).data.publicUrl;
assert.equal((await fetch(url)).status, 200);
await photos(dorj).remove([`${bat.id}/1.jpg`]);
assert.equal((await photos(bat).list(bat.id)).data.length, 1, "another driver cannot delete the photo");

// The photo under review stays as the admin saw it; other uploads can go, and there is a limit on them.
const put = (d, n) => photos(d).upload(`${d.id}/${n}.jpg`, jpeg, { contentType: "image/jpeg" });
const saved = await bat.client.rpc("save_profile", {
  p_name: "Бат", p_vehicle_type: "porter", p_vehicle_model: "", p_plate: "1234УБА", p_photo_path: `${bat.id}/1.jpg`, p_consent_version: "test",
});
assert.ifError(saved.error);
assert.ifError((await admin.rpc("set_approval", { p_driver: bat.id, p_approval: "approved" })).error);
for (const n of [2, 3, 4, 5]) assert.ifError((await put(bat, n)).error);
assert.ok((await put(bat, 6)).error, "at most five files");
await photos(bat).remove([1, 2, 3, 4, 5].map((n) => `${bat.id}/${n}.jpg`));
assert.deepEqual((await photos(bat).list(bat.id)).data.map((f) => f.name), ["1.jpg"], "only the profile photo stays");

// Documents: open to their driver and the server, to nobody else.
const papers = (d) => d.client.storage.from("driver-documents");
const paper = (d, folder, n) => papers(d).upload(`${folder}/${n}.jpg`, jpeg, { contentType: "image/jpeg" });
for (const n of [1, 2]) assert.ifError((await paper(bat, bat.id, n)).error);
assert.ok((await paper(dorj, bat.id, 3)).error, "a driver cannot add to another driver's documents");
assert.ifError((await papers(bat).download(`${bat.id}/1.jpg`)).error);
assert.ok((await papers(dorj).download(`${bat.id}/1.jpg`)).error, "another driver cannot open them");
assert.ok((await papers(dorj).createSignedUrl(`${bat.id}/1.jpg`, 60)).error, "or make a link to them");
assert.notEqual((await fetch(papers(bat).getPublicUrl(`${bat.id}/1.jpg`).data.publicUrl)).status, 200, "there is no public address");
await papers(dorj).remove([`${bat.id}/1.jpg`]);
assert.ifError((await bat.client.rpc("submit_documents", { p_license_path: `${bat.id}/1.jpg`, p_certificate_path: `${bat.id}/2.jpg` })).error);
const sent = await admin.from("driver_documents").select("submitted_at, license_path, certificate_path").eq("driver_id", bat.id).single();
assert.ifError(sent.error);
const links = await admin.storage.from("driver-documents").createSignedUrls([sent.data.license_path, sent.data.certificate_path], 60);
for (const { signedUrl } of links.data) assert.equal((await fetch(signedUrl)).status, 200, "the server's link opens");
assert.ifError((await admin.rpc("review_documents", { p_driver: bat.id, p_submitted: sent.data.submitted_at, p_verified: true })).error);
assert.ok((await paper(bat, bat.id, 3)).error, "nothing more to send once verified");
await papers(bat).remove([1, 2].map((n) => `${bat.id}/${n}.jpg`));
assert.equal((await admin.storage.from("driver-documents").list(bat.id)).data.length, 0, "a driver can remove their own");

// An account without a verified phone cannot use the photo storage.
const login = { email: "someone@example.com", password: "password-123" };
const { data: someone } = await admin.auth.admin.createUser({ ...login, email_confirm: true });
const stranger = { client: createClient(API_URL, ANON_KEY, options), id: someone.user.id };
assert.ifError((await stranger.client.auth.signInWithPassword(login)).error);
assert.ok((await put(stranger, 1)).error, "a phone number is required");

function listen(d) {
  const received = [];
  return new Promise((resolve, reject) => {
    d.client
      .channel("drivers-chat")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, (e) => received.push(e.new))
      .subscribe((status, error) => {
        if (status === "SUBSCRIBED") resolve(received);
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") reject(error ?? new Error(status));
      });
  });
}
const [heard, overheard] = await Promise.all([listen(dorj), listen(pending)]);
await new Promise((r) => setTimeout(r, 5000)); // the server attaches to the table shortly after subscribing
assert.ifError((await bat.client.from("messages").insert({ driver_id: bat.id, body: "Сайн уу" })).error);
await new Promise((r) => setTimeout(r, 5000));
assert.deepEqual(heard.map((m) => [m.author_name, m.body]), [["Бат", "Сайн уу"]], "an approved driver hears the chat live");
assert.equal(overheard.length, 0, "an unapproved driver hears nothing");

assert.ifError((await bat.client.rpc("delete_account")).error);
assert.equal((await admin.auth.admin.getUserById(bat.id)).data.user, null);
// The app removes the photos right after the account, with the session it still holds.
await photos(bat).remove([`${bat.id}/1.jpg`]);
assert.equal((await admin.storage.from("truck-photos").list(bat.id)).data.length, 0, "photos are gone too");

console.log("Sign-in, photos, live chat and account deletion work.");
process.exit(0);
