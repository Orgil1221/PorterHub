"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { estimate, HELPER_PRICE, MAX_HELPERS, money, showPrice, type Range } from "@/lib/price";
import { ONLINE_DEMO, type CustomerOrder, type VehicleType } from "@/lib/types";
import type { Point } from "./map-view";
import { ON_MAP, type Place } from "./search";

const PHONE_KEY = "order-phone"; // typed once, kept in this browser

const ERRORS: Record<string, string> = {
  order_exists: "Таны өмнөх захиалга идэвхтэй байна. Эхлээд түүнийг цуцлана уу.",
  rate_limited: "Хэт олон захиалга үлдээлээ. Нэг цагийн дараа дахин оролдоно уу.",
};

export const km = (m: number) => `${(m / 1000).toFixed(1)} км`;
const NO_PRICE = "Үнийг жолоочтой тохирно";

/** What the customer has filled in so far; it outlives trips to the map and the search. */
export type Draft = { helpers: number; cargo: string };
export const EMPTY: Draft = { helpers: 0, cargo: "" };

export function OrderForm({
  type,
  from,
  to,
  distance,
  draft,
  onDraft,
  onEdit,
  onSent,
}: {
  type: VehicleType;
  /** Null until the customer has shown where the cargo is. */
  from: Place | null;
  to: Place | null;
  /** By road, in metres; null until it is known. */
  distance: number | null;
  draft: Draft;
  onDraft: (draft: Draft) => void;
  onEdit: (which: "from" | "to") => void;
  onSent: () => Promise<void>;
}) {
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => setPhone(localStorage.getItem(PHONE_KEY) ?? ""), []);
  const fromName = useName(from);
  const toName = useName(to);
  const price = estimate(type, draft.helpers);

  const send = async () => {
    if (!from || !to) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/order", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          type: type.code,
          from: { ...from.at, label: fromName },
          to: { ...to.at, label: toName },
          distance,
          helpers: draft.helpers,
          cargo: draft.cargo,
          phone,
        }),
      });
      if (!res.ok) throw new Error((await res.json()).error);
      localStorage.setItem(PHONE_KEY, phone);
      await onSent();
    } catch (e) {
      setError(ERRORS[(e as Error).message] ?? "Илгээж чадсангүй. Дахин оролдоно уу.");
      setBusy(false);
    }
  };

  return (
    <form
      className="order-form"
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
      <div className="stops">
        <Stop title="Хаанаас" name={from && (fromName || ON_MAP)} ask="Ачих газраа сонгоно уу" onClick={() => onEdit("from")} />
        <Stop title="Хаашаа" name={to && (toName || ON_MAP)} ask="Буулгах газраа сонгоно уу" onClick={() => onEdit("to")} />
      </div>
      <fieldset>
        <legend>Ачиж зөөлцөх нэмэлт хүн</legend>
        <div className="helpers">
          {Array.from({ length: MAX_HELPERS + 1 }, (_, n) => (
            <button key={n} type="button" aria-pressed={draft.helpers === n} onClick={() => onDraft({ ...draft, helpers: n })}>
              {n || "Үгүй"}
            </button>
          ))}
        </div>
        <p className="hint">Нэг хүн +{money(HELPER_PRICE)} ₮. Ачааг тань зөөж, ачиж, буулгалцана.</p>
      </fieldset>
      <label>
        Юу зөөх вэ? (заавал биш)
        <textarea
          value={draft.cargo}
          onChange={(e) => onDraft({ ...draft, cargo: e.target.value })}
          maxLength={300}
          rows={2}
          placeholder="Буйдан, хөргөгч, 10 хайрцаг. 5 давхар, лифттэй"
        />
      </label>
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
            placeholder="Жолооч энэ дугаарт залгана"
            pattern="\d{8}"
            title="8 оронтой дугаар"
            required
          />
        </span>
      </label>
      <Price range={price} distance={distance} />
      {error && (
        <p className="notice" role="alert">
          {error}
        </p>
      )}
      <button className="primary" disabled={busy || !from || !to}>
        {busy ? "Илгээж байна…" : !from ? "Ачих газраа сонгоно уу" : !to ? "Буулгах газраа сонгоно уу" : "Захиалга үлдээх"}
      </button>
      <p className="hint">Хаяг, ачааг ойрхон жолооч нар харна. Утасны дугаар зөвхөн захиалгыг авсан жолоочид харагдана.</p>
    </form>
  );
}

/** The name of a point the customer put on the map, where HiHi's map knows one. */
export function useName(place: Place | null): string {
  const [found, setFound] = useState<{ at: Point; name: string } | null>(null);
  const at = place?.at;
  const label = place?.label;
  useEffect(() => {
    if (!at || label || !process.env.NEXT_PUBLIC_HIHI_KEY) return;
    let gone = false;
    import("./hihi")
      .then(({ nameOf }) => nameOf(at))
      .then((name) => !gone && setFound({ at, name }))
      .catch(console.warn); // The point itself is enough for the driver.
    return () => {
      gone = true;
    };
  }, [at, label]);
  return label || (found && found.at === at ? found.name : "");
}

export function Stop({ title, name, ask, onClick }: { title: string; name: string | null; ask?: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick}>
      <i aria-hidden="true" />
      <span className="who">
        <small>{title}</small>
        <strong className={name ? undefined : "missing"}>{name || ask}</strong>
      </span>
      <span className="change">{name ? "Солих" : "Сонгох"}</span>
    </button>
  );
}

function Price({ range, distance }: { range: Range; distance: number | null }) {
  const price = showPrice(range);
  return (
    <div className="price" aria-live="polite">
      <span>
        Баримжаа үнэ
        {distance !== null && <small>Ойролцоогоор {km(distance)}</small>}
      </span>
      <strong>{price || NO_PRICE}</strong>
      {price && <small>Эцсийн үнийг жолоочтой утсаар тохирно.</small>}
    </div>
  );
}

/** Leads from a truck type to the order form. */
export function OrderOffer({ type, onClick }: { type: VehicleType; onClick: () => void }) {
  const price = showPrice(estimate(type));
  return (
    <div className="offer">
      <p>
        <b>{price || NO_PRICE}</b>
        <small>{price ? "Нэг явалтын баримжаа үнэ" : "Захиалга үлдээвэл жолооч өөрөө залгана"}</small>
      </p>
      <button className="primary" onClick={onClick}>
        Захиалга үлдээх
      </button>
    </div>
  );
}

const showPhone = (phone: string) => phone.replace(/^\+976(\d{4})(\d{4})$/, "$1-$2");

/** The order that was left, until a driver agrees to it. */
export function OrderCard({ order, typeName, onChanged, onAgain }: { order: CustomerOrder; typeName: string; onChanged: () => Promise<void>; onAgain: () => void }) {
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const { state, driver } = order;
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const cancel = async () => {
    setBusy(true);
    const res = await fetch("/api/order", { method: "DELETE" }).catch(() => null);
    if (res?.ok) await onChanged();
    if (!alive.current) return;
    setFailed(!res?.ok);
    setBusy(false);
  };

  let title: string;
  let detail: ReactNode;
  if (state === "held" && driver) {
    title = `${driver.name} захиалгыг тань авлаа`;
    detail = ONLINE_DEMO ? "Жинхэнэ хувилбарт жолооч тан руу залгаж, үнэ, цагаа тохирно." : "Удахгүй тан руу залгаж, үнэ, цагаа тохирно.";
  } else if (state === "expired") {
    title = "Жолооч олдсонгүй";
    detail = "Нэг цагийн дотор хэн ч авсангүй. Дахин илгээх эсвэл сул машин руу шууд залгаарай.";
  } else {
    title = "Жолооч хайж байна";
    detail = order.drivers ? `Захиалга ойрхон ${order.drivers} сул жолоочид харагдаж байна.` : "Одоогоор ойрхон сул жолооч алга. Сул болмогц нь захиалгыг тань харна.";
  }

  return (
    <section className={`order ${state}`} aria-live="polite">
      <h2>{title}</h2>
      <p>{detail}</p>
      <p className="trip">
        {order.from_label || ON_MAP} <span aria-label="–">→</span> {order.to_label || ON_MAP}
      </p>
      <p className="trip-more">
        {[typeName, km(order.distance_m), showPrice(order) || NO_PRICE, order.helpers > 0 && `${order.helpers} туслах хүн`].filter(Boolean).join(" · ")}
      </p>
      {state === "held" && driver && !ONLINE_DEMO && (
        <>
          <p>
            {driver.vehicle_model && `${driver.vehicle_model}, `}улсын дугаар <b>{driver.plate}</b>
          </p>
          <a className="primary" href={`tel:${driver.phone}`}>
            {showPhone(driver.phone)} руу залгах
          </a>
        </>
      )}
      {failed && <p role="alert">Цуцалж чадсангүй. Дахин оролдоно уу.</p>}
      {state === "expired" ? (
        <div className="pair">
          <button className="primary" onClick={onAgain}>
            Дахин илгээх
          </button>
          <button className="secondary" onClick={cancel} disabled={busy}>
            Хаах
          </button>
        </div>
      ) : sure ? (
        <div className="pair">
          <button className="danger" onClick={cancel} disabled={busy}>
            Тийм, цуцлах
          </button>
          <button className="secondary" onClick={() => setSure(false)} disabled={busy}>
            Үгүй
          </button>
        </div>
      ) : (
        <button className="link" onClick={() => setSure(true)}>
          Захиалга цуцлах
        </button>
      )}
    </section>
  );
}
