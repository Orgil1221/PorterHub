// A stand-in for Supabase, for looking at the website without an account or Docker. Demo only:
// a real PostgreSQL inside Node runs the real migrations, and this answers the requests the website makes.
// Everything lives in memory, so each start is fresh. The driver app is not covered.
import { randomBytes } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { PGlite } from "@electric-sql/pglite";
import { postgis } from "@electric-sql/pglite-postgis";
import { ADMIN, ADS, DRIVERS, MESSAGES, REPORTS, SMS_CODE } from "./data.mjs";

const ANSWER_AFTER_S = 20; // a called driver "agrees" after this long
const PLAY_MS = 5000;
const JOB_LASTS_S = 180; // and is free again after this long

// Loops between places in Ulaanbaatar. Street data © OpenStreetMap contributors (ODbL), routed by OSRM.
const ROUTES = JSON.parse(await readFile(new URL("routes.json", import.meta.url), "utf8"));

const migrations = new URL("../../supabase/migrations/", import.meta.url);
const name = (text) => {
  if (!/^[a-z_][a-z0-9_]*$/.test(text)) throw new Error(`Unsupported name: ${text}`);
  return `"${text}"`;
};

async function openDatabase() {
  const db = await PGlite.create({ extensions: { postgis } });
  await db.exec(await readFile(new URL("setup.sql", import.meta.url), "utf8"));
  for (const file of (await readdir(migrations)).filter((f) => f.endsWith(".sql")).sort()) {
    const sql = await readFile(new URL(file, migrations), "utf8");
    try {
      await db.exec(sql.replace("create extension if not exists pg_cron;", "")); // setup.sql replaces it
    } catch (error) {
      throw new Error(`${file}: ${error.message}`);
    }
  }
  return db;
}

/** Runs statements as a signed-in driver, through the same functions the driver app calls. */
const asDriver = (db, id, work) =>
  db.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [id]);
    await tx.exec("set local role authenticated");
    return work(tx);
  });
const move = (tx, d) => tx.query("select public.update_location($1, $2)", [d.lat, d.lng]);

async function fill(db) {
  const admin = await db.query("insert into auth.users (email) values ($1) returning id", [ADMIN.email]);
  await db.query("insert into public.admins values ($1)", [admin.rows[0].id]);

  const drivers = [];
  for (const [i, d] of DRIVERS.entries()) {
    const phone = `976000000${String(i + 1).padStart(2, "0")}`;
    const user = await db.query("insert into auth.users (phone, phone_confirmed_at) values ($1, now()) returning id", [phone]);
    const route = ROUTES[i % ROUTES.length];
    const at = Math.floor((route.length * ((i * 0.37) % 1)));
    const driver = { ...d, id: user.rows[0].id, route, at, lat: route[at][0], lng: route[at][1], speed: 7 + (i % 4) };
    drivers.push(driver);
    await asDriver(db, driver.id, (tx) =>
      tx.query("select public.save_profile($1, $2, $3, $4, $5, 'demo', $6, $7)", [d.name, d.type, d.model, d.plate, `${driver.id}/${d.type}-photo.webp`, d.body ?? null, d.insured ?? null]),
    );
    if (d.verified || d.papers) {
      const paths = ["license", "certificate"].map((kind) => `${driver.id}/${kind}.jpg`);
      for (const path of paths) await db.query("insert into storage.objects values ('driver-documents', $1)", [path]);
      await asDriver(db, driver.id, (tx) => tx.query("select public.submit_documents($1, $2)", paths));
      if (d.verified) await db.query("select public.review_documents(driver_id, submitted_at, true) from public.driver_documents where driver_id = $1", [driver.id]);
    }
    const approval = d.approval ?? "approved";
    if (approval !== "pending") {
      await db.query("select public.set_approval($1, $2::public.driver_approval, $3)", [driver.id, approval, d.note ?? null]);
    }
    if (approval === "approved") {
      await asDriver(db, driver.id, async (tx) => {
        await tx.query("select public.set_status($1::public.driver_status)", [d.status ?? "free"]);
        await move(tx, driver);
      });
    }
    for (const [n, rating] of (d.ratings ?? []).entries()) {
      await db.query(
        `insert into public.calls (driver_id, caller_hash, ip_hash, created_at, agreed, price, answered_at, rating)
         values ($1, 'demo', 'demo', now() - make_interval(hours => $2), true, 60000, now() - make_interval(hours => $2), $3)`,
        [driver.id, 5 + n * 20, rating],
      );
    }
  }
  for (const [i, reason] of REPORTS) {
    await db.query("insert into public.reports (driver_id, caller_hash, reason) values ($1, 'demo', $2)", [drivers[i].id, reason]);
  }
  for (const [i, body, reporters = []] of MESSAGES) {
    const message = await db.query("insert into public.messages (driver_id, body) values ($1, $2) returning id", [drivers[i].id, body]);
    for (const r of reporters) {
      await asDriver(db, drivers[r].id, (tx) => tx.query("select public.report_message($1)", [message.rows[0].id]));
    }
  }
  for (const [i, a] of ADS.entries()) {
    const phone = `976000001${String(i + 1).padStart(2, "0")}`;
    const user = await db.query("insert into auth.users (phone, phone_confirmed_at) values ($1, now()) returning id", [phone]);
    const ad = await db.query("select public.post_ad($1, $2, $3, $4, $5, $6, public.today_ub() + $7::integer, $8, $9, $10) as id", [
      user.rows[0].id, a.name, a.from_place, a.from_detail, a.to_place, a.to_detail, a.days, a.cargo, a.vehicle_type, a.price,
    ]);
    if (i === 0) await asDriver(db, drivers[0].id, (tx) => tx.query("select public.call_ad($1)", [ad.rows[0].id]));
  }
  return { drivers, adminId: admin.rows[0].id };
}

/** Moves a driver along their loop of real streets. */
function drive(d) {
  let left = (d.speed * PLAY_MS) / 1000;
  while (left > 0) {
    const next = d.route[(d.at + 1) % d.route.length];
    const [north, east] = [(next[0] - d.lat) * 111_200, (next[1] - d.lng) * 74_600]; // metres, at Ulaanbaatar
    const gap = Math.hypot(north, east);
    const share = gap > left ? left / gap : 1;
    d.lat += (next[0] - d.lat) * share;
    d.lng += (next[1] - d.lng) * share;
    if (share === 1) d.at = (d.at + 1) % d.route.length;
    left -= gap;
  }
}

/** Plays the drivers: they drive around, take orders, agree to calls, and finish jobs. */
async function play(db, drivers) {
  // One look at the orders per driver is enough: whoever sees one that has waited a little takes it.
  const waiting = await db.query(
    `select distinct d.id from public.orders o join public.drivers d on d.vehicle_type = o.vehicle_type and d.status = 'free'
      where public.order_is_open(o) and o.created_at < now() - make_interval(secs => $1)`,
    [ANSWER_AFTER_S],
  );
  for (const { id } of waiting.rows) {
    await asDriver(db, id, async (tx) => {
      const seen = await tx.query("select id from public.open_orders() limit 1");
      if (seen.rows[0]) await tx.query("select public.take_order($1)", [seen.rows[0].id]);
    }).catch(() => {});
  }
  const answered = await db.query(
    `select id, driver_id from public.calls where answered_at is null and created_at < now() - make_interval(secs => $1)`,
    [ANSWER_AFTER_S],
  );
  // A driver asks for the number of a visitor's cargo ad a little after it is posted.
  await db.query(
    `insert into public.cargo_ad_calls (ad_id, driver_id) select a.id, $1 from public.cargo_ads a
      where a.phone not like '+97600%' and a.created_at < now() - make_interval(secs => $2) on conflict do nothing`,
    [drivers[0].id, ANSWER_AFTER_S],
  );
  for (const call of answered.rows) {
    await asDriver(db, call.driver_id, (tx) => tx.query("select public.answer_call($1, true, 60000)", [call.id])).catch(() => {});
  }
  const done = await db.query(
    `select d.id from public.drivers d where d.status = 'busy' and d.approval = 'approved'
        and (select max(c.answered_at) from public.calls c where c.driver_id = d.id and c.caller_hash <> 'demo')
            < now() - make_interval(secs => $1)`,
    [JOB_LASTS_S],
  );
  for (const { id } of done.rows) {
    await asDriver(db, id, (tx) => tx.query("select public.set_status('free')"));
  }
  // The admin page may approve a waiting driver: give them a place and put them on duty.
  const onDuty = await db.query("select id, status from public.drivers where approval = 'approved'");
  for (const { id, status } of onDuty.rows) {
    const d = drivers.find((one) => one.id === id);
    if (!d) continue;
    drive(d);
    await asDriver(db, id, async (tx) => {
      if (status === "off") await tx.query("select public.set_status('free')");
      await move(tx, d);
    });
  }
}

/** Stands in for a photo of a document. */
const samplePaper = (kind) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300" font-family="sans-serif" text-anchor="middle">
  <rect width="400" height="300" fill="#dde2ee"/><rect x="40" y="50" width="320" height="200" rx="14" fill="#fff"/>
  <text x="200" y="145" font-size="24" fill="#16203a">${kind === "license" ? "Жолооны үнэмлэх" : "Машины гэрчилгээ"}</text>
  <text x="200" y="185" font-size="20" fill="#5a6480">Жишээ зураг</text></svg>`;

/** Turns "id, name, driver:drivers (id, name)" into columns; the part in brackets is the row it refers to, or a driver's documents. */
function columns(select) {
  return select
    .split(/,(?![^(]*\))/)
    .map((part) => {
      const joined = /^(\w+):(\w+)\((.+)\)$/.exec(part.replace(/\s/g, ""));
      if (!joined) return `t.${name(part.trim())}`;
      const [, alias, table, inner] = joined;
      const fields = inner.split(",").map((c) => `j.${name(c)}`).join(", ");
      return `(select to_json(x) from (select ${fields} from public.${name(table)} j where ${table === "driver_documents" ? "j.driver_id = t.id" : `j.id = t.${name(`${alias}_id`)}`}) x) as ${name(alias)}`;
    })
    .join(", ");
}

/** The small part of the PostgREST language that the website uses. */
function statement(method, path, params, body) {
  const values = [];
  const bind = (value) => `$${values.push(value)}`;
  const rpc = /^rpc\/(\w+)$/.exec(path);
  if (rpc) {
    const args = Object.entries(body ?? {}).map(([key, value]) => `${name(key)} => ${bind(value)}`);
    return { rpc: rpc[1], sql: `select * from public.${name(rpc[1])}(${args.join(", ")})`, values };
  }

  const table = `public.${name(path)}`;
  const where = [];
  for (const [key, value] of params) {
    if (["select", "order", "limit", "columns"].includes(key)) continue;
    if (value === "is.null") where.push(`t.${name(key)} is null`);
    else if (value.startsWith("eq.")) where.push(`t.${name(key)}::text = ${bind(value.slice(3))}`);
    else throw new Error(`Unsupported filter: ${key}=${value}`);
  }
  const filter = where.length ? ` where ${where.join(" and ")}` : "";
  if (method === "GET") {
    const [column, direction] = (params.get("order") ?? "").split(".");
    const order = column ? ` order by t.${name(column)}${direction === "desc" ? " desc" : ""}` : "";
    const limit = params.has("limit") ? ` limit ${Number(params.get("limit"))}` : "";
    return { sql: `select ${columns(params.get("select"))} from ${table} t${filter}${order}${limit}`, values };
  }
  if (method !== "POST" && !where.length) throw new Error("A change needs a filter");
  if (method === "DELETE") return { sql: `delete from ${table} t${filter}`, values };

  const fields = Object.keys(body).map(name);
  const row = `select ${fields.map((f) => `r.${f}`).join(", ")} from json_populate_record(null::${table}, ${bind(JSON.stringify(body))}::json) r`;
  if (method === "POST") return { sql: `insert into ${table} (${fields.join(", ")}) ${row}`, values };
  if (method === "PATCH") return { sql: `update ${table} t set (${fields.join(", ")}) = (${row})${filter}`, values };
  throw new Error(`Unsupported method: ${method}`);
}

export async function startBackend({ port, sites, secretKey }) {
  const db = await openDatabase();
  const { drivers, adminId } = await fill(db);
  let playing = false;
  setInterval(async () => {
    if (playing) return;
    playing = true;
    await play(db, drivers).catch((error) => console.error("Demo drivers:", error.message));
    playing = false;
  }, PLAY_MS);

  const sessions = new Map(); // token -> its kind and user
  const customers = new Map(); // phone -> user
  const invited = new Map(); // phone -> name given when a code was asked for
  const admin = { id: adminId, aud: "authenticated", role: "authenticated", email: ADMIN.email, app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() };
  const part = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const newSession = (user) => {
    const expires_at = Math.floor(Date.now() / 1000) + 3600;
    const payload = { sub: user.id, exp: expires_at, role: "authenticated", session_id: randomBytes(8).toString("hex") };
    const access_token = `${part({ alg: "HS256", typ: "JWT" })}.${part(payload)}.${randomBytes(32).toString("base64url")}`;
    const refresh_token = randomBytes(16).toString("hex");
    sessions.set(access_token, { kind: "access", user }).set(refresh_token, { kind: "refresh", user });
    return { access_token, refresh_token, token_type: "bearer", expires_in: 3600, expires_at, user };
  };

  async function auth(request, action, params, body) {
    const token = request.headers.authorization?.replace(/^Bearer /, "");
    const known = sessions.get(token);
    if (action === "otp") {
      const phone = String(body.phone).replace(/\D/g, "");
      if (!customers.has(phone) && !body.create_user) return [422, { error_code: "otp_disabled", message: "Signups not allowed for otp" }];
      invited.set(phone, body.data ?? {});
      return [200, {}];
    }
    if (action === "verify") {
      const phone = String(body.phone).replace(/\D/g, "");
      if (!invited.has(phone) || body.token !== SMS_CODE) return [403, { error_code: "otp_expired", message: "Token has expired or is invalid" }];
      if (!customers.has(phone)) {
        const row = await db.query("insert into auth.users (phone, phone_confirmed_at) values ($1, now()) returning id", [phone]);
        customers.set(phone, { ...admin, id: row.rows[0].id, email: "", phone, user_metadata: invited.get(phone) });
      }
      invited.delete(phone);
      return [200, newSession(customers.get(phone))];
    }
    if (action === "user" && request.method === "PUT" && known?.kind === "access") {
      Object.assign(known.user.user_metadata, body.data);
      return [200, known.user];
    }
    if (action === "token" && params.get("grant_type") === "password") {
      if (body.email === ADMIN.email && body.password === ADMIN.password) return [200, newSession(admin)];
      return [400, { code: "invalid_credentials", message: "Invalid login credentials" }];
    }
    const renewed = sessions.get(body.refresh_token);
    if (action === "token" && renewed?.kind === "refresh") {
      sessions.delete(body.refresh_token);
      return [200, newSession(renewed.user)];
    }
    if (action === "user" && known?.kind === "access") return [200, known.user];
    if (action === "logout") {
      sessions.delete(token);
      return [204];
    }
    return [action === "token" ? 400 : 401, { code: "bad_jwt", message: "Not signed in" }];
  }

  async function rest(request, path, params, body) {
    const customer = sessions.get(request.headers.authorization?.replace(/^Bearer /, ""))?.user;
    if (path === "rpc/delete_account" && customer?.phone) {
      customers.delete(customer.phone);
      await db.query("delete from auth.users where id = $1", [customer.id]);
      for (const [token, session] of sessions) if (session.user === customer) sessions.delete(token);
      return [204];
    }
    if (request.headers.apikey !== secretKey) return [401, { message: "Only the website's server may ask this" }];
    const { sql, values, rpc } = statement(request.method, path, params, body);
    const rows = await db.transaction(async (tx) => {
      await tx.exec("set local role service_role");
      if (request.method !== "GET" && !rpc) return tx.query(sql, values).then(() => null);
      if (rpc) {
        const found = await tx.query("select prorettype = 'void'::regtype as void from pg_proc where pronamespace = 'public'::regnamespace and proname = $1", [rpc]);
        if (found.rows[0]?.void) return tx.query(sql, values).then(() => null);
      }
      const result = await tx.query(`select coalesce(json_agg(q), '[]')::text as json from (${sql}) q`, values);
      return JSON.parse(result.rows[0].json);
    });
    if (rows === null) return [204];
    if (!request.headers.accept?.includes("vnd.pgrst.object")) return [200, rows];
    if (rows.length === 1) return [200, rows[0]];
    return [406, { code: "PGRST116", message: "JSON object requested, multiple (or no) rows returned", details: `The result contains ${rows.length} rows`, hint: null }];
  }

  const server = createServer(async (request, response) => {
    const send = (status, body, type = "application/json") => {
      response.writeHead(status, {
        "content-type": type,
        "access-control-allow-origin": sites.includes(request.headers.origin) ? request.headers.origin : sites[0],
        vary: "origin",
        "access-control-allow-headers": request.headers["access-control-request-headers"] ?? "*",
        "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE",
      });
      response.end(body === undefined ? undefined : typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body));
    };
    try {
      if (request.method === "OPTIONS") return send(204);
      const { pathname, searchParams } = new URL(request.url, "http://localhost");
      const photo = /^\/storage\/v1\/object\/public\/.+\/(\w+-photo\.webp)$/.exec(pathname);
      if (photo) return send(200, await readFile(new URL(`../public/trucks/${photo[1]}`, import.meta.url)), "image/webp");
      const paper = /^\/storage\/v1\/object\/sign\/driver-documents\/.+\/(license|certificate)\.jpg$/.exec(pathname);
      if (paper && request.method === "GET") return send(200, samplePaper(paper[1]), "image/svg+xml");
      let text = "";
      for await (const chunk of request) text += chunk;
      const body = text ? JSON.parse(text) : undefined;
      const [, area, path] = /^\/(auth|rest)\/v1\/(.+)$/.exec(pathname) ?? [];
      if (area === "auth") return send(...(await auth(request, path, searchParams, body ?? {})));
      if (area === "rest") return send(...(await rest(request, path, searchParams, body)));
      if (pathname.startsWith("/storage/v1/object/list/")) return send(200, []); // customers have no files
      if (pathname.startsWith("/storage/") && request.headers.apikey !== secretKey) return send(401, { message: "Only the website's server may ask this" });
      if (pathname === "/storage/v1/object/sign/driver-documents") {
        return send(200, body.paths.map((path) => ({ path, error: null, signedURL: `/object/sign/driver-documents/${path}?token=demo` })));
      }
      if (pathname === "/storage/v1/object/driver-documents" && request.method === "DELETE") return send(200, []);
      send(404, { message: "Not part of the demo" });
    } catch (error) {
      // Same shape as PostgREST, so errors the database raises on purpose reach the website unchanged.
      send(400, { code: error.code ?? "demo", message: error.message, details: null, hint: null });
    }
  });
  await new Promise((resolve, reject) => server.once("error", reject).listen(port, "127.0.0.1", resolve));
  return server;
}
