"use client";

import type { User } from "@supabase/supabase-js";
import { useEffect, useRef, useState } from "react";
import { NAME_KEY } from "@/lib/account";
import { supabase } from "@/lib/browser";
import { ONLINE_DEMO } from "@/lib/types";
import { Brand } from "./brand";

const DEMO_CODE = process.env.NEXT_PUBLIC_DEMO_CODE;
const RESEND_S = 60;

const ERRORS: Record<string, string> = {
  otp_expired: "Код буруу эсвэл хугацаа нь дууссан байна.",
  otp_disabled: "Энэ дугаар бүртгэлгүй байна. Бүртгүүлэх хэсгийг сонгоно уу.",
  user_not_found: "Энэ дугаар бүртгэлгүй байна. Бүртгүүлэх хэсгийг сонгоно уу.",
  phone_provider_disabled: "Утсаар нэвтрэх үйлчилгээ хараахан нээгдээгүй байна. Бүртгэлгүйгээр машин хайж, залгаж болно.",
  over_sms_send_rate_limit: "Код дөнгөж сая илгээсэн. Нэг минутын дараа дахин оролдоно уу.",
  over_request_rate_limit: "Хэт олон удаа оролдлоо. Хэсэг хугацааны дараа дахин оролдоно уу.",
  sms_send_failed: "SMS илгээж чадсангүй. Дугаараа шалгаад дахин оролдоно уу.",
};
const explain = (error: { code?: string }) => ERRORS[error.code ?? ""] ?? "Холбогдож чадсангүй. Дахин оролдоно уу.";
export const showPhone = (phone = "") => phone.replace(/^\+?976(\d{4})(\d{4})$/, "$1-$2");
export const nameOf = (user: User) => String(user.user_metadata?.name ?? "");

/** Who is signed in here; undefined until known. */
export function useAccount() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  useEffect(() => {
    if (ONLINE_DEMO) return;
    const { data } = supabase().auth.onAuthStateChange((_event, session) => {
      const found = session?.user ?? null;
      setUser(found);
      if (found?.phone) localStorage.setItem(NAME_KEY, nameOf(found));
      else localStorage.removeItem(NAME_KEY);
    });
    return () => data.subscription.unsubscribe();
  }, []);
  return user;
}

export function Account() {
  const user = useAccount();
  if (ONLINE_DEMO)
    return (
      <main className="page account">
        <Brand home />
        <h1>Нэвтрэх</h1>
        <p className="notice">Энэ бол туршилтын хувилбар тул бүртгэл хараахан нээгдээгүй байна.</p>
        <a className="primary" href="/">
          Бүртгэлгүйгээр үзэх
        </a>
      </main>
    );
  return (
    <main className="page account">
      <Brand home />
      {user === undefined ? <p className="hint">Ачаалж байна…</p> : user?.phone ? <Profile user={user} /> : <SignIn />}
    </main>
  );
}

/** Asks for a phone number, then for the code sent to it. */
export function SignIn({ join = false }: { join?: boolean }) {
  const [joining, setJoining] = useState(join);
  const [phone, setPhone] = useState("");
  const [name, setName] = useState("");
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState("");
  const [wait, setWait] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const codeField = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (sent) codeField.current?.focus();
  }, [sent]);
  useEffect(() => {
    if (!wait) return;
    const timer = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  const number = `+976${phone}`;
  const send = async () => {
    setBusy(true);
    setError("");
    const { error } = await supabase().auth.signInWithOtp({
      phone: number,
      options: { shouldCreateUser: joining, data: joining ? { name: name.trim() } : undefined },
    });
    setBusy(false);
    if (error) return setError(explain(error));
    setCode("");
    setSent(true);
    setWait(RESEND_S);
  };
  const verify = async (token: string) => {
    setBusy(true);
    setError("");
    const { data, error } = await supabase().auth.verifyOtp({ phone: number, token, type: "sms" });
    if (error) {
      setBusy(false);
      setCode("");
      codeField.current?.focus();
      return setError(explain(error));
    }
    // Someone who already had an account keeps it; only a missing name is filled in.
    if (joining && data.user && !nameOf(data.user)) await supabase().auth.updateUser({ data: { name: name.trim() } });
  };

  if (sent)
    return (
      <>
        <h1>Кодоо оруулна уу</h1>
        <p>
          <b>{showPhone(number)}</b> дугаарт {DEMO_CODE ? "код илгээх байсан" : "6 оронтой код илгээлээ"}.
        </p>
        {DEMO_CODE && (
          <p className="notice">
            Туршилтын горим: SMS илгээхгүй. Код нь <b>{DEMO_CODE}</b>.
          </p>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            verify(code);
          }}
        >
          <label>
            SMS код
            <input
              ref={codeField}
              className="code"
              value={code}
              onChange={(e) => {
                const digits = e.target.value.replace(/\D/g, "").slice(0, 6);
                setCode(digits);
                if (digits.length === 6 && !busy) verify(digits);
              }}
              inputMode="numeric"
              autoComplete="one-time-code"
              required
            />
          </label>
          {error && (
            <p className="notice" role="alert">
              {error}
            </p>
          )}
          <button className="primary" disabled={busy || code.length !== 6}>
            {busy ? "Шалгаж байна…" : "Үргэлжлүүлэх"}
          </button>
        </form>
        <div className="code-actions">
          <button className="link" disabled={wait > 0 || busy} onClick={send}>
            {wait > 0 ? `Дахин код авах (${wait})` : "Дахин код авах"}
          </button>
          <button
            className="link"
            onClick={() => {
              setSent(false);
              setError("");
            }}
          >
            Дугаар солих
          </button>
        </div>
      </>
    );

  return (
    <>
      <h1>{joining ? "Бүртгүүлэх" : "Нэвтрэх"}</h1>
      <div className="switch" role="group" aria-label="Нэвтрэх эсвэл бүртгүүлэх">
        {[false, true].map((join) => (
          <button
            key={String(join)}
            aria-pressed={joining === join}
            onClick={() => {
              setJoining(join);
              setError("");
            }}
          >
            {join ? "Бүртгүүлэх" : "Нэвтрэх"}
          </button>
        ))}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        {joining && (
          <label>
            Таны нэр
            <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" minLength={2} maxLength={60} required />
          </label>
        )}
        <label>
          Утасны дугаар
          <span className="phone-field">
            <span aria-hidden="true">+976</span>
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").replace(/^976(?=\d{8})/, "").slice(0, 8))}
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              placeholder="8 оронтой дугаар"
              pattern="\d{8}"
              title="8 оронтой дугаар"
              required
            />
          </span>
        </label>
        {joining && (
          <label className="agree">
            <input type="checkbox" required />
            <span>
              <a href="/nuutslal">Нууцлалын бодлогыг</a> зөвшөөрч байна
            </span>
          </label>
        )}
        {error && (
          <p className="notice" role="alert">
            {error}
          </p>
        )}
        <button className="primary" disabled={busy}>
          {busy ? "Түр хүлээнэ үү…" : "Код авах"}
        </button>
      </form>
      <p className="hint">Нууц үг хэрэггүй. SMS-ээр ирсэн кодоор нэвтэрнэ.</p>
      <p className="account-links">
        <a href="/">Бүртгэлгүйгээр машин хайх</a>
        <a href="/jolooch">Жолооч болох</a>
      </p>
    </>
  );
}

async function removeFiles(bucket: string, folder: string) {
  const files = supabase().storage.from(bucket);
  const { data, error } = await files.list(folder);
  if (error || !data.length) return { error };
  return files.remove(data.map((f) => `${folder}/${f.name}`));
}

function Profile({ user }: { user: User }) {
  const [name, setName] = useState(nameOf(user));
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const changed = name.trim() !== nameOf(user);

  const run = async (work: () => PromiseLike<{ error: { code?: string; message?: string } | null }>, done: string) => {
    setBusy(true);
    setMessage("");
    const { error } = await work();
    setBusy(false);
    if (error) setMessage(error.message === "blocked" ? "Энэ бүртгэлийг устгах боломжгүй. Бидэнтэй холбогдоно уу." : explain(error));
    else setMessage(done);
    return !error;
  };

  return (
    <>
      <h1>Сайн байна уу{nameOf(user) && `, ${nameOf(user)}`}</h1>
      <p className="hint">{showPhone(user.phone)}</p>
      <a className="primary" href="/">
        Машин хайх
      </a>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          run(() => supabase().auth.updateUser({ data: { name: name.trim() } }), "Хадгаллаа.");
        }}
      >
        <label>
          Таны нэр
          <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" minLength={2} maxLength={60} required />
        </label>
        <button className="secondary" disabled={busy || !changed}>
          Нэр хадгалах
        </button>
      </form>
      {message && (
        <p className="notice" role="status">
          {message}
        </p>
      )}
      <button className="secondary" onClick={() => supabase().auth.signOut({ scope: "local" })}>
        Гарах
      </button>
      <details>
        <summary>Бүртгэлээ устгах</summary>
        <p>Нэр, утасны дугаар тань устана. Жолоочийн бүртгэлтэй бол тэр бас бүх түүхтэйгээ устана. Буцаах боломжгүй.</p>
        <button
          className="danger"
          disabled={busy}
          onClick={async () => {
            const ok = await run(async () => {
              // A driver's photos live outside the database. Documents go first, the profile photo only once the profile is gone.
              const papers = await removeFiles("driver-documents", user.id);
              if (papers.error) return papers;
              const gone = await supabase().rpc("delete_account");
              if (!gone.error) await removeFiles("truck-photos", user.id);
              return gone;
            }, "");
            if (ok) await supabase().auth.signOut({ scope: "local" });
          }}
        >
          Бүрмөсөн устгах
        </button>
      </details>
    </>
  );
}
