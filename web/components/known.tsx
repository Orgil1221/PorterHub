"use client";

import { useCallback, useEffect, useState } from "react";
import { listed, readKnown, writeKnown, type Known } from "@/lib/known";
import { truckModel, type MyTruck, type Truck } from "@/lib/types";
import type { Point } from "./map-view";

const REFRESH_MS = 15_000;
type Someone = Pick<Truck, "id" | "name" | "vehicle_type" | "vehicle_model">;

/** The drivers this browser remembers, and which of them are free now: null until known. */
export function useKnown(point: Point, mine: MyTruck | null) {
  const [known, setKnown] = useState<Known[]>([]);
  const [free, setFree] = useState<Truck[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const read = () => setKnown(readKnown());
    read();
    addEventListener("storage", read); // another tab changed it
    return () => removeEventListener("storage", read);
  }, []);

  /** Changes what is remembered about one driver, adding them if they are new. */
  const change = useCallback((who: Someone, more: (now: Known | undefined) => Partial<Known>) => {
    const { id, name, vehicle_type, vehicle_model } = who;
    setKnown((shown) => {
      const stored = readKnown();
      const now = stored.find((d) => d.id === id);
      const next: Known = { saved: false, called: null, ...now, id, name, vehicle_type, vehicle_model, ...more(now) };
      // Someone just unsaved stays on the screen, so that a slip of the finger can be undone.
      const undone = shown.filter((d) => !listed(d) && d.id !== id);
      return writeKnown([next, ...stored.filter((d) => d.id !== id), ...undone]);
    });
  }, []);
  const called = useCallback((who: Someone) => change(who, () => ({ called: Date.now() })), [change]);
  const save = useCallback((who: Someone, saved: boolean) => change(who, () => ({ saved })), [change]);
  /** Forgets the calls. Saved drivers stay. */
  const clear = useCallback(() => setKnown(writeKnown(readKnown().filter((d) => d.saved).map((d) => ({ ...d, called: null })))), []);

  // A driver who took this customer's order was never called from here, but did the job.
  const hired = mine?.id;
  useEffect(() => {
    if (mine) change(mine, (now) => ({ called: now?.called ?? Date.now() }));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each job, not for each position
  }, [hired, change]);

  const ids = known.map((d) => d.id).sort().join(",");
  useEffect(() => {
    if (!ids) return;
    const abort = new AbortController();
    const load = async () => {
      if (document.hidden) return;
      try {
        const query = new URLSearchParams({ ids, lat: String(point.lat), lng: String(point.lng) });
        const res = await fetch(`/api/known?${query}`, { signal: abort.signal });
        if (!res.ok) throw new Error(String(res.status));
        const found: { known: string[]; free: Truck[] } = await res.json();
        setFree(found.free);
        setFailed(false);
        // Whoever deleted their account is forgotten here too.
        const gone = ids.split(",").filter((id) => !found.known.includes(id));
        if (gone.length) setKnown(writeKnown(readKnown().filter((d) => !gone.includes(d.id))));
      } catch {
        if (!abort.signal.aborted) setFailed(true);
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
  }, [ids, point]);

  return { known, free, failed, called, save, clear };
}

const Heart = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12 20.5S3.5 15.4 3.5 9.3A4.7 4.7 0 0 1 12 6.6a4.7 4.7 0 0 1 8.5 2.7c0 6.1-8.5 11.2-8.5 11.2z" />
  </svg>
);

export const SaveButton = ({ saved, name, onSave }: { saved: boolean; name?: string; onSave: (saved: boolean) => void }) => (
  <button className={name ? "save" : "save worded"} aria-pressed={saved} aria-label={name && `${name}: хадгалах`} onClick={() => onSave(!saved)}>
    <Heart />
    {!name && (saved ? "Хадгалсан" : "Хадгалах")}
  </button>
);

/** Leads to the list, once there is one. */
export function KnownLink({ known, free, onClick }: { known: Known[]; free: Truck[] | null; onClick: () => void }) {
  const drivers = known.filter(listed);
  if (!drivers.length) return null;
  const now = free?.filter((t) => drivers.some((d) => d.id === t.id)).length;
  return (
    <button className="known-link" onClick={onClick}>
      <Heart />
      <span className="who">
        <strong>Миний жолооч нар</strong>
        <small>Залгасан, хадгалсан: {drivers.length}</small>
      </span>
      {!!now && <span className="free-count">{now} сул</span>}
    </button>
  );
}

const day = (ms: number) => {
  const date = new Date(ms);
  const midnight = new Date().setHours(0, 0, 0, 0);
  if (ms >= midnight) return "Өнөөдөр залгасан";
  const year = date.getFullYear() === new Date().getFullYear() ? "" : `${date.getFullYear()} оны `;
  return `${year}${date.getMonth() + 1}-р сарын ${date.getDate()}-нд залгасан`;
};

export function KnownList({
  known,
  free,
  failed,
  typeName,
  distance,
  onOpen,
  onSave,
  onClear,
}: {
  known: Known[];
  free: Truck[] | null;
  failed: boolean;
  typeName: (code: string) => string;
  distance: (m: number) => string;
  onOpen: (truck: Truck) => void;
  onSave: (who: Known, saved: boolean) => void;
  onClear: () => void;
}) {
  // Rows keep their place while the list is open, even when their heart is tapped.
  const [first] = useState(() => new Set(known.filter((d) => d.saved).map((d) => d.id)));
  const [sure, setSure] = useState(false);
  const recent = [...known].sort((a, b) => (b.called ?? 0) - (a.called ?? 0));
  const row = (d: Known) => {
    const truck = free?.find((t) => t.id === d.id);
    return (
      <li key={d.id}>
        <button disabled={!truck} onClick={() => truck && onOpen(truck)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="photo" src={truck?.photo ?? `/trucks/${truckModel(d.vehicle_type)}-photo.webp`} alt="" />
          <span className="who">
            <strong>{truck?.name ?? d.name}</strong>
            <small>{[typeName(d.vehicle_type), d.vehicle_model].filter(Boolean).join(", ")}</small>
            {d.called && <small className="wrap">{day(d.called)}</small>}
          </span>
          {free && !failed && <span className={truck ? "distance" : "distance none"}>{truck ? distance(truck.distance_m) : "Сул биш"}</span>}
        </button>
        <SaveButton saved={d.saved} name={d.name} onSave={(saved) => onSave(d, saved)} />
      </li>
    );
  };
  const saved = recent.filter((d) => first.has(d.id));
  const others = recent.filter((d) => !first.has(d.id));

  return (
    <>
      {failed && <p className="notice">Хэн сул байгааг шалгаж чадсангүй. Дахин оролдож байна.</p>}
      {!known.length && <p className="empty">Залгасан, хадгалсан жолооч тань энд харагдана.</p>}
      {saved.length > 0 && (
        <section className="known">
          <h2>Хадгалсан</h2>
          <ul className="trucks">{saved.map(row)}</ul>
        </section>
      )}
      {others.length > 0 && (
        <section className="known">
          <h2>Өмнө залгасан</h2>
          <ul className="trucks">{others.map(row)}</ul>
        </section>
      )}
      {known.length > 0 && <p className="hint">Жолооч сул болмогц эндээс дарж залгана. Жагсаалт зөвхөн энэ утас, хөтөч дээр хадгалагдана.</p>}
      {known.some((d) => d.called) && (
        <button className="link" onClick={() => (sure ? (onClear(), setSure(false)) : setSure(true))} onBlur={() => setSure(false)}>
          {sure ? "Дахин дарвал дуудлагын түүх арилна" : "Дуудлагын түүхийг арилгах"}
        </button>
      )}
    </>
  );
}
