"use client";

import type { User } from "@supabase/supabase-js";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { CAPITAL, dayFromNow, dayText, detailText, MAX_DAYS_AHEAD, PLACES, priceText, routeText } from "@/lib/ads";
import { supabase } from "@/lib/browser";
import { ONLINE_DEMO, type Ad, type MyAd, type VehicleType } from "@/lib/types";
import { nameOf, showPhone, SignIn, useAccount } from "./account";
import { Brand } from "./brand";

const ERRORS: Record<string, string> = {
  too_many_ads: "Нэг дор 5, өдөрт 10 хүртэл зар оруулна. Хуучин зараа хаагаад дахин оролдоно уу.",
  bad_date: "Ачих өдрөө өнөөдрөөс хойш 90 хоногийн дотор сонгоно уу.",
  bad_request: "Мэдээллээ шалгаад дахин оролдоно уу.",
  unauthorized: "Дахин нэвтэрнэ үү.",
};
const FAILED = "Холбогдож чадсангүй. Дахин оролдоно уу.";
const STATES = { open: "", closed: "Хаасан", removed: "Админ буулгасан", past: "Өдөр нь өнгөрсөн" };

async function api(path: string, body?: unknown) {
  const { data } = ONLINE_DEMO ? { data: null } : await supabase().auth.getSession();
  const token = data?.session?.access_token;
  const res = await fetch(`/api/${path}`, {
    method: body ? "POST" : "GET",
    headers: { "content-type": "application/json", ...(token && { authorization: `Bearer ${token}` }) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const answer = await res.json().catch(() => null);
  if (!res.ok) throw new Error(ERRORS[answer?.error] ?? FAILED);
  return answer;
}

export function Ads({ types }: { types: VehicleType[] }) {
  const user = useAccount();
  const [writing, setWriting] = useState(false);
  const [ads, setAds] = useState<Ad[] | null>(null);
  const [mine, setMine] = useState<MyAd[]>([]);
  const [message, setMessage] = useState("");
  const userId = user?.id;

  const load = useCallback(async () => {
    try {
      const found = await api("ads");
      setAds(found.ads);
      setMine(found.mine);
    } catch (e) {
      setMessage((e as Error).message);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load, userId]);

  const close = async (id: number) => {
    try {
      await api("ads/close", { ad: id });
      setMessage("Зарыг хаалаа.");
    } catch (e) {
      setMessage((e as Error).message);
    }
    await load();
  };

  const typeName = (code: string | null) => (code ? (types.find((t) => t.code === code)?.name ?? code) : "Машин хамаагүй");
  const others = ads?.filter((a) => !mine.some((m) => m.id === a.id));

  if (writing)
    return (
      <main className="page account">
        <Brand home />
        <button className="back" onClick={() => setWriting(false)}>
          ← Зарууд руу буцах
        </button>
        {ONLINE_DEMO ? (
          <p className="notice">Энэ бол туршилтын хувилбар тул зар оруулах хэсэг хараахан нээгдээгүй байна.</p>
        ) : user?.phone ? (
          <AdForm
            user={user}
            types={types}
            onPosted={async () => {
              setWriting(false);
              setMessage("Зар орлоо. Жолооч нар апп дээрээсээ хараад тан руу залгана.");
              await load();
            }}
          />
        ) : user === undefined ? (
          <p className="hint">Ачаалж байна…</p>
        ) : (
          <>
            <p className="notice">Жолооч нар залгах тул зар оруулахын өмнө утасны дугаараа баталгаажуулна.</p>
            <SignIn join />
          </>
        )}
      </main>
    );

  return (
    <main className="page">
      <Brand home />
      <h1>Орон нутгийн ачааны зар</h1>
      <p>Хэзээ, хаашаа, юу ачихаа зарла. Тэр зүгт явах жолооч нар өөрсдөө тан руу залгана.</p>
      <button
        className="primary"
        onClick={() => {
          setMessage("");
          setWriting(true);
        }}
      >
        Зар оруулах
      </button>
      {message && (
        <p className="notice" role="status">
          {message}
        </p>
      )}

      {mine.length > 0 && (
        <>
          <h2>Миний зар</h2>
          <ul className="ads">
            {mine.map((a) => (
              <AdCard key={a.id} ad={a} typeName={typeName}>
                {a.state === "open" ? (
                  <>
                    <p className="hint">{a.calls ? `${a.calls} жолооч дугаарыг тань авсан` : "Одоогоор жолооч залгаагүй байна"}</p>
                    <button className="secondary" onClick={() => close(a.id)}>
                      Машин олдсон, зарыг хаах
                    </button>
                  </>
                ) : (
                  <p className="hint">{STATES[a.state]}</p>
                )}
              </AdCard>
            ))}
          </ul>
        </>
      )}

      <h2>{mine.length ? "Бусад зар" : "Одоогийн зарууд"}</h2>
      {!others && !message && <p className="hint">Ачаалж байна…</p>}
      {others?.length === 0 && <p className="empty">Одоогоор зар алга.</p>}
      <ul className="ads">{others?.map((a) => <AdCard key={a.id} ad={a} typeName={typeName} />)}</ul>
      <p className="hint">
        Жолооч уу? Зар оруулсан хүн рүү жолоочийн аппаас залгана. <a href="/jolooch">Жолооч болох</a>
      </p>
    </main>
  );
}

function AdCard({ ad, typeName, children }: { ad: Ad; typeName: (code: string | null) => string; children?: ReactNode }) {
  return (
    <li>
      <p className="ad-top">
        <span className="ad-day">{dayText(ad.load_date)}</span>
        <span>{priceText(ad.price)}</span>
      </p>
      <h3>{routeText(ad)}</h3>
      {detailText(ad) && <p className="hint">{detailText(ad)}</p>}
      <p>{ad.cargo}</p>
      <p className="hint">{typeName(ad.vehicle_type)}</p>
      {children}
    </li>
  );
}

function AdForm({ user, types, onPosted }: { user: User; types: VehicleType[]; onPosted: () => Promise<void> }) {
  const [from, setFrom] = useState(CAPITAL);
  const [to, setTo] = useState("");
  const [price, setPrice] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (form: FormData) => {
    if (from === CAPITAL && to === CAPITAL) return setError("Хот доторх ачаанд газрын зургаас ойрхон машинаа сонгоорой. Энд орон нутгийн чиглэл оруулна.");
    setBusy(true);
    setError("");
    try {
      await api("ads", { ...Object.fromEntries(form), from_place: from, to_place: to, price: price ? Number(price) : null });
      await onPosted();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <>
      <h1>Зар оруулах</h1>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit(new FormData(e.currentTarget));
        }}
      >
        <label>
          Ачих өдөр
          <input name="load_date" type="date" min={dayFromNow(0)} max={dayFromNow(MAX_DAYS_AHEAD)} required />
        </label>
        <div className="pair">
          <Place label="Хаанаас" value={from} onChange={setFrom} />
          <Place label="Хаашаа" value={to} onChange={setTo} />
        </div>
        <button
          type="button"
          className="link"
          onClick={() => {
            setFrom(to || CAPITAL);
            setTo(from);
          }}
        >
          Чиглэлийг солих
        </button>
        <label>
          Ачих газар (заавал биш)
          <input name="from_detail" maxLength={80} placeholder="Баянзүрх, 13-р хороолол" />
        </label>
        <label>
          Буулгах газар (заавал биш)
          <input name="to_detail" maxLength={80} placeholder="Сум, байршил" />
        </label>
        <label>
          Юу ачих вэ?
          <textarea name="cargo" minLength={3} maxLength={300} rows={2} placeholder="Гэрийн тавилга, 500 кг орчим" required />
        </label>
        <label>
          Машины төрөл
          <select name="vehicle_type" defaultValue="">
            <option value="">Хамаагүй</option>
            {types
              .filter((t) => t.active)
              .map((t) => (
                <option key={t.code} value={t.code}>
                  {t.name}
                </option>
              ))}
          </select>
        </label>
        <label>
          Санал болгох үнэ, төгрөг (заавал биш)
          <input
            inputMode="numeric"
            value={price.replace(/\B(?=(\d{3})+$)/g, " ")}
            onChange={(e) => setPrice(e.target.value.replace(/\D/g, "").slice(0, 8))}
            placeholder="Хоосон бол утсаар тохирно"
          />
        </label>
        <label>
          Таны нэр
          <input name="name" defaultValue={nameOf(user)} autoComplete="name" minLength={2} maxLength={60} required />
        </label>
        <p className="hint">
          Жолооч нар <b>{showPhone(user.phone)}</b> дугаар руу залгана. Дугаар нь зөвхөн залгах гэж байгаа жолоочид харагдана.
        </p>
        {error && (
          <p className="notice" role="alert">
            {error}
          </p>
        )}
        <button className="primary" disabled={busy}>
          {busy ? "Түр хүлээнэ үү…" : "Зар оруулах"}
        </button>
      </form>
    </>
  );
}

function Place({ label, value, onChange }: { label: string; value: string; onChange: (place: string) => void }) {
  return (
    <label>
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value)} required>
        <option value="" disabled>
          Сонгох
        </option>
        {PLACES.map((p) => (
          <option key={p}>{p}</option>
        ))}
      </select>
    </label>
  );
}
