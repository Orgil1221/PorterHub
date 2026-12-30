"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/browser";
import { dayText, detailText, priceText, routeText } from "@/lib/ads";
import type { AdminAd, AdminDocuments, AdminDriver, AdminMessage, AdminReport, AdminSummary, Approval, VehicleType } from "@/lib/types";
import { Tags } from "./tags";

type Tab = Approval | "documents" | "ads" | "reports" | "messages" | "types";

const TABS: { key: Tab; label: string }[] = [
  { key: "pending", label: "Шалгах" },
  { key: "documents", label: "Бичиг баримт" },
  { key: "approved", label: "Зөвшөөрсөн" },
  { key: "rejected", label: "Татгалзсан" },
  { key: "blocked", label: "Хаасан" },
  { key: "ads", label: "Ачааны зар" },
  { key: "reports", label: "Гомдол" },
  { key: "messages", label: "Чатын гомдол" },
  { key: "types", label: "Машины төрөл" },
];

const STATUS = { off: "Амарсан", free: "Сул", busy: "Ачаатай" };
const date = (iso: string) => new Date(iso).toLocaleString("sv-SE", { timeZone: "Asia/Ulaanbaatar" }).slice(0, 16);

class ApiError extends Error {}

async function api<T>(path: string, body?: unknown): Promise<T> {
  const { data } = await supabase().auth.getSession();
  const res = await fetch(`/api/admin/${path}`, {
    method: body ? "POST" : "GET",
    headers: { authorization: `Bearer ${data.session?.access_token ?? ""}`, "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  // The session is no longer valid on the server: show the sign-in form instead of an error.
  if (res.status === 401) await supabase().auth.signOut({ scope: "local" });
  if (!res.ok) throw new ApiError(res.status === 403 ? "forbidden" : res.status === 409 ? "changed" : "failed");
  return res.json();
}

export function Admin() {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  useEffect(() => {
    const { data } = supabase().auth.onAuthStateChange((_event, session) => setSignedIn(!!session));
    return () => data.subscription.unsubscribe();
  }, []);
  if (signedIn === null) return <main className="page">Ачаалж байна…</main>;
  return signedIn ? <Dashboard /> : <SignIn />;
}

function SignIn() {
  const [error, setError] = useState("");
  return (
    <main className="page">
      <h1>Админ нэвтрэх</h1>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          const { error } = await supabase().auth.signInWithPassword({
            email: String(form.get("email")),
            password: String(form.get("password")),
          });
          setError(error ? "И-мэйл эсвэл нууц үг буруу байна." : "");
        }}
      >
        <label>
          И-мэйл
          <input name="email" type="email" autoComplete="username" required />
        </label>
        <label>
          Нууц үг
          <input name="password" type="password" autoComplete="current-password" required />
        </label>
        {error && <p className="notice">{error}</p>}
        <button className="primary">Нэвтрэх</button>
      </form>
    </main>
  );
}

function Dashboard() {
  const [tab, setTab] = useState<Tab>("pending");
  const [drivers, setDrivers] = useState<AdminDriver[] | null>(null);
  const [reports, setReports] = useState<AdminReport[] | null>(null);
  const [messages, setMessages] = useState<AdminMessage[] | null>(null);
  const [papers, setPapers] = useState<AdminDocuments[] | null>(null);
  const [ads, setAds] = useState<AdminAd[] | null>(null);
  const [types, setTypes] = useState<VehicleType[] | null>(null);
  const [summary, setSummary] = useState<AdminSummary | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const [totals, allTypes] = await Promise.all([api<AdminSummary>("summary"), api<VehicleType[]>("types")]);
      setSummary(totals);
      setTypes(allTypes);
      if (tab === "reports") setReports(await api<AdminReport[]>("reports"));
      else if (tab === "documents") setPapers(await api<AdminDocuments[]>("documents"));
      else if (tab === "ads") setAds(await api<AdminAd[]>("ads"));
      else if (tab === "messages") setMessages(await api<AdminMessage[]>("messages"));
      else if (tab !== "types") setDrivers(await api<AdminDriver[]>(`drivers?approval=${tab}`));
      setError("");
    } catch (e) {
      setError(
        (e as Error).message === "forbidden" ? "Энэ бүртгэл админ эрхгүй байна." : "Ачаалж чадсангүй. Дахин оролдоно уу.",
      );
    }
  }, [tab]);

  useEffect(() => {
    setDrivers(null);
    setReports(null);
    setMessages(null);
    setPapers(null);
    setAds(null);
    load();
  }, [load]);

  const act = async (path: string, body: unknown) => {
    try {
      await api(path, body);
      await load();
    } catch (e) {
      if ((e as Error).message === "changed") await load();
      setError((e as Error).message === "changed" ? "Жолооч мэдээллээ сая өөрчилсөн байна. Дахин шалгана уу." : "Хадгалж чадсангүй. Дахин оролдоно уу.");
    }
  };
  const review = (driver: string, submitted_at: string, verified: boolean, note?: string) => act("documents", { driver, submitted_at, verified, note });
  const setApproval = (driver: string, approval: Approval, note?: string) => act("drivers", { driver, approval, note });
  const waiting: Partial<Record<Tab, number>> = { pending: summary?.pending, documents: summary?.documents, reports: summary?.reports, messages: summary?.messages };

  const list = { reports, messages, documents: papers, ads, types }[tab as string] ?? drivers;
  const typeName = (code: string) => types?.find((t) => t.code === code)?.name ?? code;
  return (
    <main className="page wide">
      <header className="admin-head">
        <h1>TeeverHub админ</h1>
        <button className="link" onClick={() => supabase().auth.signOut()}>
          Гарах
        </button>
      </header>
      {summary && (
        <dl className="totals">
          <Total label="Одоо сул" value={summary.free_now} />
          <Total label="Одоо ачаатай" value={summary.busy_now} />
          <Total label="Өнөөдрийн дуудлага" value={summary.calls_today} note={`${summary.agreed_today} тохирсон`} />
          <Total label="7 хоногийн дуудлага" value={summary.calls_week} note={`${summary.agreed_week} тохирсон`} />
          <Total label="Зөвшөөрсөн жолооч" value={summary.approved} note={`${summary.pending} шалгах`} />
        </dl>
      )}
      <nav className="types tabs" aria-label="Ангилал">
        {TABS.map((t) => (
          <button key={t.key} aria-current={tab === t.key ? "page" : undefined} onClick={() => setTab(t.key)}>
            {t.label}
            {!!waiting[t.key] && <span className="count">{waiting[t.key]}</span>}
          </button>
        ))}
      </nav>
      {error && <p className="notice">{error}</p>}
      {!list && !error && <p className="empty">Ачаалж байна…</p>}
      {list?.length === 0 && <p className="empty">Одоогоор хоосон байна.</p>}

      <ul className="cards">
        {/* An answer for the tab left a moment ago may still arrive. */}
        {drivers?.filter((d) => d.approval === tab).map((d) => (
          <li key={d.id}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {d.photo ? <a href={d.photo} target="_blank" rel="noreferrer"><img src={d.photo} alt={`${d.name}: машины зураг`} /></a> : <p className="notice">Зураггүй</p>}
            <h2>{d.name}</h2>
            <p>
              <a href={`tel:${d.phone}`}>{d.phone}</a>
            </p>
            <p>
              {[typeName(d.vehicle_type), d.vehicle_model].filter(Boolean).join(", ")}, <b>{d.plate}</b>
            </p>
            <Tags truck={{ ...d, verified: d.documents?.state === "verified" }} />
            <p>
              Бүртгүүлсэн {date(d.created_at)}
              {d.approval === "approved" && `, одоо ${STATUS[d.status].toLowerCase()}`}
            </p>
            <div className="actions">
              {d.approval !== "approved" && (
                <button className="primary" onClick={() => setApproval(d.id, "approved")}>
                  Зөвшөөрөх
                </button>
              )}
              {d.approval === "approved" && (
                <button className="danger" onClick={() => setApproval(d.id, "blocked")}>
                  Хаах
                </button>
              )}
            </div>
            {d.review_note && <p>Шалтгаан: {d.review_note}</p>}
            {d.approval === "pending" && (
              <Refuse title="Татгалзах" example="Улсын дугаар зурган дээр харагдахгүй байна" onSend={(note) => setApproval(d.id, "rejected", note)} />
            )}
            {d.documents?.state === "verified" && (
              <Refuse
                title="Баталгаажсан тэмдгийг авах"
                example="Үнэмлэхийн хугацаа дууссан байна"
                onSend={(note) => review(d.id, d.documents!.submitted_at, false, note)}
              />
            )}
          </li>
        ))}
        {papers?.map((p) => (
          <li key={p.driver.id}>
            <div className="papers">
              <Paper src={p.license} label="Жолооны үнэмлэх" />
              <Paper src={p.certificate} label="Машины гэрчилгээ" />
            </div>
            <h2>{p.driver.name}</h2>
            <p>
              <a href={`tel:${p.driver.phone}`}>{p.driver.phone}</a>
            </p>
            <p>
              {[typeName(p.driver.vehicle_type), p.driver.vehicle_model].filter(Boolean).join(", ")}, <b>{p.driver.plate}</b>
            </p>
            <p className="hint">Нэр, улсын дугаар, ангилал, хүчинтэй хугацааг тулгана уу. Шийдвэр гаргамагц зураг устана.</p>
            <div className="actions">
              <button className="primary" disabled={!p.license || !p.certificate} onClick={() => review(p.driver.id, p.submitted_at, true)}>
                Баталгаажуулах
              </button>
            </div>
            <Refuse title="Буцаах" example="Үнэмлэхийн зураг бүдэг байна" onSend={(note) => review(p.driver.id, p.submitted_at, false, note)} />
          </li>
        ))}
        {reports?.map((r) => (
          <li key={r.id}>
            <h2>{r.driver.name}</h2>
            <p>
              <a href={`tel:${r.driver.phone}`}>{r.driver.phone}</a>, <b>{r.driver.plate}</b>
            </p>
            <blockquote>{r.reason}</blockquote>
            <p>{date(r.created_at)}</p>
            <div className="actions">
              <button className="secondary" onClick={() => act("reports", { report: r.id })}>
                Шийдсэн
              </button>
              {r.driver.approval !== "blocked" && (
                <button className="danger" onClick={() => setApproval(r.driver.id, "blocked")}>
                  Жолоочийг хаах
                </button>
              )}
            </div>
          </li>
        ))}
        {ads?.map((a) => (
          <li key={a.id}>
            <h2>{routeText(a)}</h2>
            {detailText(a) && <p>{detailText(a)}</p>}
            <p>
              <b>{dayText(a.load_date)}</b>, {a.vehicle_type ? typeName(a.vehicle_type) : "машин хамаагүй"}, {priceText(a.price)}
            </p>
            <blockquote>{a.cargo}</blockquote>
            <p>
              {a.name}, <a href={`tel:${a.phone}`}>{a.phone}</a>
            </p>
            <p>
              Оруулсан {date(a.created_at)}, {a.calls} жолооч дугаарыг авсан
            </p>
            {a.reports > 0 && <p className="notice">{a.reports} жолооч гомдол гаргасан</p>}
            <div className="actions">
              <button className="danger" onClick={() => act("ads", { ad: a.id })}>
                Зарыг буулгах
              </button>
            </div>
          </li>
        ))}
        {messages?.map((m) => (
          <li key={m.id}>
            <h2>{m.name}</h2>
            <p>
              <a href={`tel:${m.phone}`}>{m.phone}</a>, <b>{m.plate}</b>
            </p>
            <blockquote>{m.body}</blockquote>
            <p>
              {date(m.created_at)}, {m.reports} хүн мэдээлсэн
            </p>
            <div className="actions">
              <button className="secondary" onClick={() => act("messages", { message: m.id, remove: false })}>
                Үлдээх
              </button>
              <button className="danger" onClick={() => act("messages", { message: m.id, remove: true })}>
                Устгах
              </button>
            </div>
            {m.approval !== "blocked" && (
              <button className="link" onClick={() => setApproval(m.driver_id, "blocked")}>
                Жолоочийг хаах
              </button>
            )}
          </li>
        ))}
        {tab === "types" && types?.map((t) => <TypeCard key={t.code} type={t} save={(body) => act("types", body)} />)}
        {tab === "types" && types && <TypeCard key={`new-${types.length}`} save={(body) => act("types", body)} />}
      </ul>
    </main>
  );
}

/** Asks for the reason, which the driver will see. */
function Refuse({ title, example, onSend }: { title: string; example: string; onSend: (note: string) => void }) {
  return (
    <details>
      <summary>{title}</summary>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSend(String(new FormData(e.currentTarget).get("note")));
        }}
      >
        <label>
          Жолоочид харагдах шалтгаан
          <textarea name="note" required maxLength={300} rows={2} placeholder={example} />
        </label>
        <button className="danger">{title}</button>
      </form>
    </details>
  );
}

function Paper({ src, label }: { src: string | null; label: string }) {
  return (
    <figure>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {src ? <a href={src} target="_blank" rel="noreferrer"><img src={src} alt={label} /></a> : <p className="notice">Зураг олдсонгүй</p>}
      <figcaption>{label}</figcaption>
    </figure>
  );
}

function Total({ label, value, note }: { label: string; value: number; note?: string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value}</dd>
      {note && <dd className="hint">{note}</dd>}
    </div>
  );
}

/** Edits one truck type, or adds a new one when no type is given. */
function TypeCard({ type, save }: { type?: VehicleType; save: (body: unknown) => Promise<void> }) {
  return (
    <li>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const { name, description, price_from, price_to } = Object.fromEntries(new FormData(e.currentTarget));
          save({ code: type?.code, name, description, price_from, price_to, active: type?.active ?? true });
        }}
      >
        <label>
          {type ? (type.active ? "Харагдаж байгаа төрөл" : "Нуусан төрөл") : "Шинэ төрөл"}
          <input name="name" defaultValue={type?.name} required maxLength={40} />
        </label>
        <label>
          Даац, хэмжээ
          <input name="description" defaultValue={type?.description} maxLength={80} placeholder="1 тонн хүртэл, тэвш 2.8 м" />
        </label>
        <div className="pair">
          <label>
            Үнэ, доод (₮)
            <input name="price_from" type="number" min={0} max={100000000} step={1} defaultValue={type?.price_from ?? ""} placeholder="Тохирно" />
          </label>
          <label>
            Үнэ, дээд (₮)
            <input name="price_to" type="number" min={0} max={100000000} step={1} defaultValue={type?.price_to ?? ""} placeholder="Тохирно" />
          </label>
        </div>
        <div className="actions">
          <button className={type ? "secondary" : "primary"}>{type ? "Хадгалах" : "Нэмэх"}</button>
          {type && (
            <button
              type="button"
              className="secondary"
              onClick={() => save({ ...type, active: !type.active })}
            >
              {type.active ? "Нуух" : "Харуулах"}
            </button>
          )}
        </div>
      </form>
    </li>
  );
}
