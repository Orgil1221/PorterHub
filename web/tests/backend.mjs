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

// A group with a voice message: its members hear it live and can play it, an approved driver outside the group cannot.
const outsider = pending;
assert.ifError((await admin.rpc("set_approval", { p_driver: outsider.id, p_approval: "approved" })).error);
const made = await bat.client.rpc("create_group", { p_name: "Яармаг", p_emoji: "🚚", p_members: [dorj.id] });
assert.ifError(made.error);
const voice = (d) => d.client.storage.from("voice-messages");
const path = `${bat.id}/voice-1.m4a`;
const sound = { contentType: "audio/mp4" };
assert.ifError((await voice(bat).upload(path, jpeg, sound)).error);
assert.ok((await voice(bat).upload(`${dorj.id}/voice-1.m4a`, jpeg, sound)).error, "a driver cannot write into another driver's folder");
assert.ok((await voice(bat).upload(`${bat.id}/voice-2.m4a`, jpeg, { contentType: "text/html" })).error, "only sound");
assert.ok((await voice(dorj).createSignedUrl(path, 60)).error, "nobody else hears an unsent recording");
const [inGroup, outside] = [heard.length, overheard.length];
const sent = await bat.client
  .from("messages")
  .insert({ driver_id: bat.id, body: "", group_id: made.data, audio_path: path, audio_seconds: 3, audio_levels: [20, 80] })
  .select("id, message_reactions(driver_id, emoji)")
  .single();
assert.ifError(sent.error);
assert.ifError((await dorj.client.from("message_reactions").insert({ message_id: sent.data.id, driver_id: dorj.id, emoji: "👍" })).error);
const seen = await bat.client.from("messages").select("id, message_reactions(driver_id, emoji)").eq("group_id", made.data);
assert.deepEqual(seen.data, [{ id: sent.data.id, message_reactions: [{ driver_id: dorj.id, emoji: "👍" }] }]);
const link = await voice(dorj).createSignedUrl(path, 60);
assert.ifError(link.error);
assert.equal((await fetch(link.data.signedUrl)).status, 200, "a member plays it");
assert.ok((await voice(outsider).createSignedUrl(path, 60)).error, "an outsider does not");
assert.ok((await voice(bat).upload(path, jpeg, { ...sound, upsert: true })).error, "a sent recording cannot be swapped");
await voice(bat).remove([path]);
assert.equal((await admin.storage.from("voice-messages").list(bat.id)).data.length, 1, "nor removed while its message stands");
assert.equal((await outsider.client.from("messages").select("id").eq("group_id", made.data)).data.length, 0);
await new Promise((r) => setTimeout(r, 4000));
assert.equal(heard.length, inGroup + 1, "a member hears the group live");
assert.equal(overheard.length, outside, "an outsider hears nothing from it");

assert.ifError((await bat.client.rpc("delete_account")).error);
assert.equal((await admin.auth.admin.getUserById(bat.id)).data.user, null);
// The app removes the photos right after the account, with the session it still holds.
await photos(bat).remove([`${bat.id}/1.jpg`]);
assert.equal((await admin.storage.from("truck-photos").list(bat.id)).data.length, 0, "photos are gone too");
await voice(bat).remove([path]);
assert.equal((await admin.storage.from("voice-messages").list(bat.id)).data.length, 0, "and recordings");

console.log("Sign-in, photos, live chat, groups, voice messages and account deletion work.");
process.exit(0);
