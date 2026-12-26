"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Job, MyTruck, Truck, VehicleType } from "@/lib/types";
import type { Point } from "./map";

const Map = dynamic(() => import("./map"), { ssr: false, loading: () => <div className="map" /> });

const SUKHBAATAR_SQUARE: Point = { lat: 47.9189, lng: 106.9176 };
const REFRESH_MS = 15_000;

type Contact = { phone: string; plate: string };

const distance = (m: number) => (m < 1000 ? `${Math.max(10, Math.round(m / 10) * 10)} м` : `${(m / 1000).toFixed(1)} км`);
const showPhone = (phone: string) => phone.replace(/^\+976(\d{4})(\d{4})$/, "$1-$2");

const stars = (t: Truck) => (t.rating ? `★ ${Number(t.rating).toFixed(1)} (${t.ratings})` : "");

const CALL_ERRORS: Record<string, string> = {
  not_available: "Энэ машин дөнгөж сая ажилд гарлаа. Өөр машин сонгоно уу.",
  rate_limited: "Хэт олон дугаар харлаа. Нэг цагийн дараа дахин оролдоно уу.",
};

export function Finder({ types }: { types: VehicleType[] }) {
  const [type, setType] = useState("");
  const [point, setPoint] = useState(SUKHBAATAR_SQUARE);
  const [moveTo, setMoveTo] = useState<Point | null>(null);
  const [trucks, setTrucks] = useState<Truck[] | null>(null);
  const [mine, setMine] = useState<MyTruck | null>(null);
  const [offline, setOffline] = useState(false);
  const [notice, setNotice] = useState("");
  const [selected, setSelected] = useState<Truck | null>(null);

  const typeDetail = types.find((t) => t.code === type)?.description;
  const typeName = (code: string) => types.find((t) => t.code === code)?.name ?? code;

  const locate = useCallback((asked: boolean) => {
    const failed = () => {
      if (asked) setNotice("Байршил тань олдсонгүй. Газрын зургийг хөдөлгөж цэгээ тавина уу.");
    };
    if (!navigator.geolocation) return failed();
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setNotice("");
        setMoveTo({ lat: p.coords.latitude, lng: p.coords.longitude });
      },
      failed,
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 },
    );
  }, []);

  useEffect(() => locate(false), [locate]);

  useEffect(() => {
    const abort = new AbortController();
    const load = async () => {
      if (document.hidden) return;
      try {
        const query = new URLSearchParams({ lat: String(point.lat), lng: String(point.lng), type });
        const res = await fetch(`/api/trucks?${query}`, { signal: abort.signal });
        if (!res.ok) throw new Error(String(res.status));
        const found: { trucks: Truck[]; mine: MyTruck | null } = await res.json();
        setTrucks(found.trucks);
        setMine(found.mine);
        // Keep the open card's distance current; a truck that left the list is no longer free.
        setSelected((open) => open && (found.trucks.find((t) => t.id === open.id) ?? open));
        setOffline(false);
      } catch {
        if (!abort.signal.aborted) setOffline(true);
      }
    };
    load();
    const timer = setInterval(load, REFRESH_MS);
    document.addEventListener("visibilitychange", load);
    return () => {
      abort.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, [point, type]);

  const select = (id: string) => setSelected(trucks?.find((t) => t.id === id) ?? null);

  return (
    <main className="finder">
      <div className="map-area">
        <Map
          start={SUKHBAATAR_SQUARE}
          moveTo={moveTo}
          trucks={trucks ?? []}
          mine={mine}
          selected={selected?.id ?? null}
          onMove={setPoint}
          onSelect={select}
        />
        <div className="brand">
          Teever<b>Hub</b>
        </div>
        <div className="pin" aria-hidden="true">
          <span>Ачаа энд</span>
        </div>
        <button className="locate" onClick={() => locate(true)} aria-label="Миний байршил">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v4M12 18v4M2 12h4M18 12h4" />
          </svg>
        </button>
      </div>

      <section className="sheet">
        {mine && <MyTruckCard truck={mine} typeName={typeName(mine.vehicle_type)} />}
        {selected ? (
          <TruckDetail
            key={selected.id}
            truck={selected}
            free={trucks?.some((t) => t.id === selected.id) ?? true}
            typeName={typeName(selected.vehicle_type)}
            pickup={point}
            onClose={() => setSelected(null)}
          />
        ) : (
          <>
            <div className="types" role="radiogroup" aria-label="Машины төрөл">
              {[{ code: "", name: "Бүгд" }, ...types.filter((t) => t.active)].map((t) => (
                <button key={t.code} role="radio" aria-checked={type === t.code} onClick={() => setType(t.code)}>
                  {t.name}
                </button>
              ))}
            </div>
            {typeDetail && <p className="hint">{typeDetail}</p>}
            <RateJob typeName={typeName} />
            {notice && <p className="notice">{notice}</p>}
            {offline && <p className="notice">Холболт тасарлаа. Дахин холбогдохыг оролдож байна.</p>}
            {trucks === null && !offline && <p className="empty">Ойрхон машин хайж байна…</p>}
            {trucks?.length === 0 && (
              <p className="empty">
                Одоогоор сул машин алга. {type ? "Өөр төрөл сонгох эсвэл хэдэн минутын дараа дахин харна уу." : "Хэдэн минутын дараа дахин харна уу."}
              </p>
            )}
            <ul className="trucks">
              {trucks?.map((t) => (
                <li key={t.id}>
                  <button onClick={() => setSelected(t)}>
                    <Photo truck={t} />
                    <span className="who">
                      <strong>{t.name}</strong>
                      <small>{[stars(t), typeName(t.vehicle_type), t.vehicle_model].filter(Boolean).join(", ")}</small>
                    </span>
                    <span className="distance">{distance(t.distance_m)}</span>
                  </button>
                </li>
              ))}
            </ul>
            <footer>
              <a href="/jolooch">Жолооч болох</a>
              <a href="/nuutslal">Нууцлал</a>
            </footer>
          </>
        )}
      </section>
    </main>
  );
}

/** Asks a returning customer about a job the driver confirmed. */
function RateJob({ typeName }: { typeName: (code: string) => string }) {
  const [job, setJob] = useState<Job | null>(null);
  const [state, setState] = useState<"ask" | "failed" | "done">("ask");

  useEffect(() => {
    fetch("/api/rate")
      .then((res) => (res.ok ? res.json() : null))
      .then((found: Job | null) => {
        if (found && localStorage.getItem("skipped-job") !== String(found.id)) setJob(found);
      })
      .catch(() => {}); // Rating is optional, so it stays out of the way when it cannot load.
  }, []);

  if (!job) return null;
  if (state === "done") return <p className="notice">Үнэлгээ өгсөнд баярлалаа.</p>;

  const rate = async (rating: number) => {
    const res = await fetch("/api/rate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ job: job.id, rating }),
    }).catch(() => null);
    setState(res?.ok ? "done" : "failed");
  };

  return (
    <div className="rate">
      <p>
        <b>{job.name}</b> ({typeName(job.vehicle_type)}) хэр ажилласан бэ?
      </p>
      <div>
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} onClick={() => rate(n)} aria-label={`5-аас ${n}`}>
            {n}
          </button>
        ))}
      </div>
      {state === "failed" && <p>Илгээж чадсангүй. Дахин дарна уу.</p>}
      <button
        className="link"
        onClick={() => {
          localStorage.setItem("skipped-job", String(job.id));
          setJob(null);
        }}
      >
        Алгасах
      </button>
    </div>
  );
}

function Photo({ truck }: { truck: Pick<Truck, "name" | "photo"> }) {
  // Driver photos are already small uploads, so they are served as they are.
  // eslint-disable-next-line @next/next/no-img-element
  return truck.photo ? <img className="photo" src={truck.photo} alt="" /> : <span className="photo">{truck.name[0]}</span>;
}

function MyTruckCard({ truck, typeName }: { truck: MyTruck; typeName: string }) {
  return (
    <div className="mine">
      <Photo truck={truck} />
      <div className="who">
        <small>Таны тохирсон машин</small>
        <strong>{truck.name}</strong>
        <small>
          {typeName}, {truck.plate}, {distance(truck.distance_m)}
        </small>
      </div>
      <a className="call" href={`tel:${truck.phone}`}>
        Залгах
      </a>
    </div>
  );
}

function TruckDetail({
  truck,
  free,
  typeName,
  pickup,
  onClose,
}: {
  truck: Truck;
  free: boolean;
  typeName: string;
  pickup: Point;
  onClose: () => void;
}) {
  const [contact, setContact] = useState<Contact | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);

  const call = async () => {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/call", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ driver: truck.id }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error);
      setContact(body);
      location.href = `tel:${body.phone}`;
    } catch (e) {
      setError(CALL_ERRORS[(e as Error).message] ?? "Холбогдож чадсангүй. Дахин оролдоно уу.");
    } finally {
      setBusy(false);
    }
  };

  const here = `https://maps.google.com/?q=${pickup.lat.toFixed(6)},${pickup.lng.toFixed(6)}`;
  const sms = [`Ачаа авах газар: ${here}`, note.trim()].filter(Boolean).join("\n");

  return (
    <div className="detail">
      <button className="back" onClick={onClose}>
        ← Бусад машин
      </button>
      <div className="head">
        <Photo truck={truck} />
        <div>
          <h2 ref={heading} tabIndex={-1}>
            {truck.name}
          </h2>
          <p>{[stars(truck), typeName, truck.vehicle_model].filter(Boolean).join(", ")}</p>
          <p>
            Танаас {distance(truck.distance_m)} зайд, {free ? "одоо сул" : "одоо сул биш"}
          </p>
        </div>
      </div>
      {!free && !contact && !error && <p className="notice">{CALL_ERRORS.not_available}</p>}
      {error && <p className="notice">{error}</p>}
      {contact ? (
        <>
          <a className="primary" href={`tel:${contact.phone}`}>
            {showPhone(contact.phone)} руу залгах
          </a>
          <p className="plate">
            Улсын дугаар <b>{contact.plate}</b>
          </p>
          <label>
            Хаягийн тайлбар (заавал биш)
            <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={120} placeholder="12-р байр, 3-р орц, 5 давхар" />
          </label>
          <a className="secondary" href={`sms:${contact.phone}?body=${encodeURIComponent(sms)}`}>
            Ачааны байршлыг SMS-ээр илгээх
          </a>
          <Report driver={truck.id} />
        </>
      ) : (
        <>
          <button className="primary" onClick={call} disabled={busy || !free}>
            {busy ? "Түр хүлээнэ үү…" : "Залгах"}
          </button>
          <p className="hint">Үнэ, цагаа жолоочтой шууд ярьж тохирно.</p>
        </>
      )}
    </div>
  );
}

function Report({ driver }: { driver: string }) {
  const [state, setState] = useState<"closed" | "open" | "sending" | "failed" | "sent">("closed");
  if (state === "closed")
    return (
      <button className="link" onClick={() => setState("open")}>
        Гомдол мэдээлэх
      </button>
    );
  if (state === "sent") return <p className="hint">Гомдлыг хүлээн авлаа. Баярлалаа.</p>;
  return (
    <form
      className="report"
      onSubmit={async (e) => {
        e.preventDefault();
        const reason = new FormData(e.currentTarget).get("reason");
        setState("sending");
        const res = await fetch("/api/report", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ driver, reason }),
        }).catch(() => null);
        setState(res?.ok ? "sent" : "failed");
      }}
    >
      <label>
        Юу болсон бэ?
        <textarea name="reason" required minLength={3} maxLength={500} rows={3} />
      </label>
      {state === "failed" && <p className="notice">Илгээж чадсангүй. Дахин оролдоно уу.</p>}
      <button className="secondary" disabled={state === "sending"}>
        Гомдол илгээх
      </button>
    </form>
  );
}
