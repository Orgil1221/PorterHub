"use client";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { useCallback, useEffect, useState } from "react";
import type { AdminDriver, AdminReport, Approval } from "@/lib/types";

const TABS: { key: Approval | "reports"; label: string }[] = [
  { key: "pending", label: "Шалгах" },
  { key: "approved", label: "Зөвшөөрсөн" },
  { key: "rejected", label: "Татгалзсан" },
  { key: "blocked", label: "Хаасан" },
  { key: "reports", label: "Гомдол" },
];

const STATUS = { off: "Амарсан", free: "Сул", busy: "Ачаатай" };
const date = (iso: string) => new Date(iso).toLocaleString("sv-SE", { timeZone: "Asia/Ulaanbaatar" }).slice(0, 16);

let auth: SupabaseClient | undefined;
function supabase() {
  auth ??= createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!);
  return auth;
}

class ApiError extends Error {}

async function api<T>(path: string, body?: unknown): Promise<T> {
  const { data } = await supabase().auth.getSession();
  const res = await fetch(`/api/admin/${path}`, {
    method: body ? "POST" : "GET",
    headers: { authorization: `Bearer ${data.session?.access_token ?? ""}`, "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new ApiError(res.status === 403 ? "forbidden" : "failed");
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
  const [tab, setTab] = useState<Approval | "reports">("pending");
  const [drivers, setDrivers] = useState<AdminDriver[] | null>(null);
  const [reports, setReports] = useState<AdminReport[] | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      if (tab === "reports") setReports(await api<AdminReport[]>("reports"));
      else setDrivers(await api<AdminDriver[]>(`drivers?approval=${tab}`));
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
    load();
  }, [load]);

  const act = async (path: string, body: unknown) => {
    try {
      await api(path, body);
      await load();
    } catch {
      setError("Хадгалж чадсангүй. Дахин оролдоно уу.");
    }
  };
  const setApproval = (driver: string, approval: Approval) => act("drivers", { driver, approval });

  const list = tab === "reports" ? reports : drivers;
  return (
    <main className="page wide">
      <header className="admin-head">
        <h1>TeeverHub админ</h1>
        <button className="link" onClick={() => supabase().auth.signOut()}>
          Гарах
        </button>
      </header>
      <nav className="types" aria-label="Ангилал">
        {TABS.map((t) => (
          <button key={t.key} aria-current={tab === t.key ? "page" : undefined} onClick={() => setTab(t.key)}>
            {t.label}
          </button>
        ))}
      </nav>
      {error && <p className="notice">{error}</p>}
      {!list && !error && <p className="empty">Ачаалж байна…</p>}
      {list?.length === 0 && <p className="empty">Одоогоор хоосон байна.</p>}

      <ul className="cards">
        {drivers?.map((d) => (
          <li key={d.id}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {d.photo ? <a href={d.photo} target="_blank" rel="noreferrer"><img src={d.photo} alt={`${d.name}: машины зураг`} /></a> : <p className="notice">Зураггүй</p>}
            <h2>{d.name}</h2>
            <p>
              <a href={`tel:${d.phone}`}>{d.phone}</a>
            </p>
            <p>
              {[d.vehicle_type, d.vehicle_model].filter(Boolean).join(", ")}, <b>{d.plate}</b>
            </p>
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
              {d.approval === "pending" && (
                <button className="secondary" onClick={() => setApproval(d.id, "rejected")}>
                  Татгалзах
                </button>
              )}
              {d.approval === "approved" && (
                <button className="danger" onClick={() => setApproval(d.id, "blocked")}>
                  Хаах
                </button>
              )}
            </div>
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
      </ul>
    </main>
  );
}
