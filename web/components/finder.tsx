"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { NAME_KEY } from "@/lib/account";
import { estimate, roadMetres, shortPrice, showPrice } from "@/lib/price";
import { commonTypes, groupTypes } from "@/lib/fleet";
import { ONLINE_DEMO, truckModel, type CustomerOrder, type Job, type MyTruck, type Truck, type VehicleType } from "@/lib/types";
import { Brand } from "./brand";
import { KnownLink, KnownList, SaveButton, useKnown } from "./known";
import { Tags } from "./tags";
import { offset, type Point, type Trip } from "./map-view";
import { EMPTY, km, OrderCard, OrderForm, OrderOffer, Stop, useName, type Draft } from "./order";
import { ON_MAP, Search, type Place } from "./search";

const Map = dynamic(() => import("./map"), { ssr: false, loading: () => <div className="map" /> });

const SUKHBAATAR_SQUARE: Point = { lat: 47.9189, lng: 106.9176 };
const REFRESH_MS = 15_000;

type Contact = { phone: string; plate: string };

const distance = (m: number) => (m < 1000 ? `${Math.max(10, Math.round(m / 10) * 10)} м` : `${(m / 1000).toFixed(1)} км`);
const showPhone = (phone: string) => phone.replace(/^\+976(\d{4})(\d{4})$/, "$1-$2");

const CALL_ERRORS: Record<string, string> = {
  not_available: "Энэ машин дөнгөж сая ажилд гарлаа. Өөр машин сонгоно уу.",
  rate_limited: "Хэт олон дугаар харлаа. Нэг цагийн дараа дахин оролдоно уу.",
};

type Which = "from" | "to";
/** With a code, `search` and `point` return to the order form of that truck type. `point` puts a place under the pin. */
type View =
  | { name: "home" }
  | { name: "search" | "point"; which: Which; code?: string }
  | { name: "all" }
  | { name: "known" }
  | { name: "type" | "order"; code: string };
const HOME: View = { name: "home" };
type Size = "home" | "half" | "fit" | "full";

const metres = (a: Point, b: Point) => {
  const { east, north } = offset(a, b);
  return Math.hypot(east, north);
};

export function Finder({ types }: { types: VehicleType[] }) {
  const [view, setView] = useState<View>(HOME);
  const [tall, setTall] = useState(false); // a type's list pulled up over the map
  const [point, setPoint] = useState(SUKHBAATAR_SQUARE);
  const [place, setPlace] = useState<Place | null>(null);
  const [to, setTo] = useState<Place | null>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [order, setOrder] = useState<CustomerOrder | null>(null);
  const [aim, setAim] = useState<Point | null>(null); // under the pin while the customer points at a place
  const [asked, setAsked] = useState(0); // counts wishes to load at once
  const loaded = useRef<(() => void)[]>([]);
  const [moveTo, setMoveTo] = useState<Point | null>(null);
  const [trucks, setTrucks] = useState<Truck[] | null>(null);
  const [counts, setCounts] = useState<Record<string, number> | null>(null);
  const [mine, setMine] = useState<MyTruck | null>(null);
  const [offline, setOffline] = useState(false);
  const [notice, setNotice] = useState("");
  // Nobody means the square where the map happens to open, unless they say so.
  const [chosen, setChosen] = useState(false);
  const [selected, setSelected] = useState<Truck | null>(null);
  const { known, free, failed, called, save, clear } = useKnown(point, mine);

  const type = view.name === "type" ? view.code : "";
  const typeName = (code: string) => types.find((t) => t.code === code)?.name ?? code;
  const show = (next: View) => {
    setView(next);
    setTall(false);
  };

  const locate = useCallback((asked: boolean, onFound?: (at: Point) => void) => {
    const failed = () => {
      if (asked) setNotice("Байршил тань олдсонгүй. Газрын зургийг хөдөлгөж цэгээ тавина уу.");
    };
    if (!navigator.geolocation) return failed();
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setNotice("");
        const at = { lat: p.coords.latitude, lng: p.coords.longitude };
        setMoveTo(at);
        onFound?.(at);
      },
      failed,
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 },
    );
  }, []);

  useEffect(() => locate(false), [locate]);

  // What moving the map changes. Once both places are chosen it changes nothing: the map shows the trip, and can be looked around on.
  const holds = view.name === "point" ? "aim" : chosen && to ? "nothing" : "pickup";
  const holding = useRef<"aim" | "nothing" | "pickup">(holds);
  // Before the map, which moves in an ordinary effect.
  useLayoutEffect(() => {
    holding.current = holds;
  }, [holds]);

  const moved = useCallback((to: Point) => {
    if (holding.current === "nothing") return;
    if (holding.current === "aim") return setAim(to);
    // The map also reports when only its size changed.
    setPoint((now) => (metres(now, to) < 1 ? now : to));
    setPlace((now) => (now && metres(now.at, to) > 60 ? null : now));
  }, []);

  const goBack = (code?: string) => show(code ? { name: "order", code } : HOME);
  /** Once the start is known, the same search bar asks for the destination, unless the order form is waiting. */
  const afterFrom = (code?: string) => (code || to ? goBack(code) : show({ name: "search", which: "to" }));
  const pick = (which: Which, code?: string) => (found: Place) => {
    setNotice("");
    if (which === "to") {
      setTo(found);
      if (pickup) setChosen(true);
      return goBack(code);
    }
    setPlace(found);
    setPoint(found.at);
    setChosen(true);
    setMoveTo({ ...found.at });
    afterFrom(code);
  };
  const pointAt = (which: Which, code?: string) => {
    const at = which === "to" && to ? to.at : point;
    setAim(at);
    setMoveTo({ ...at });
    show({ name: "point", which, code });
  };
  /** Ends pointing at a place: the pin stands for the pickup again. */
  const endPoint = (which: Which, code: string | undefined, keep: boolean) => {
    if (which === "from" && keep && aim) {
      setPoint(aim);
      setPlace((now) => (now && metres(now.at, aim) > 60 ? null : now));
      setChosen(true);
      setMoveTo({ ...aim });
      return afterFrom(code);
    }
    if (keep && aim) {
      setTo({ label: "", at: aim });
      if (pickup) setChosen(true);
    }
    setMoveTo({ ...point });
    goBack(code);
  };
  // Resizing alone shifts the middle by a metre or two.
  const pickup = useMemo<Place | null>(
    () => (chosen || metres(point, SUKHBAATAR_SQUARE) > 30 ? { label: place?.label ?? "", at: point } : null),
    [place, chosen, point],
  );
  // The way between the two places.
  const ends = useMemo(() => (chosen && to ? { from: point, to: to.at } : null), [chosen, point, to]);
  const [way, setWay] = useState<{ ends: Trip; path: Point[] | null; metres: number } | null>(null);
  useEffect(() => {
    if (!ends) return;
    let gone = false;
    const { from, to } = ends;
    const find = process.env.NEXT_PUBLIC_HIHI_KEY ? import("./hihi").then(({ findWay }) => findWay(from, to)) : Promise.resolve(null);
    find
      .catch((error) => {
        console.warn(error);
        return null;
      })
      .then((found) => !gone && setWay({ ends, ...(found ?? { path: null, metres: roadMetres(from, to) }) }));
    return () => {
      gone = true;
    };
  }, [ends]);
  const found = way && way.ends === ends ? way : null;
  const trip = useMemo<Trip | null>(() => (holds === "nothing" && ends ? { ...ends, path: found?.path } : null), [holds, ends, found]);
  const reload = () =>
    new Promise<void>((done) => {
      loaded.current.push(done);
      setAsked((n) => n + 1);
    });

  useEffect(() => {
    const abort = new AbortController();
    const load = async () => {
      if (document.hidden) return;
      try {
        const query = new URLSearchParams({ lat: String(point.lat), lng: String(point.lng), type });
        const res = await fetch(`/api/trucks?${query}`, { signal: abort.signal });
        if (!res.ok) throw new Error(String(res.status));
        const found: { trucks: Truck[]; mine: MyTruck | null; order: CustomerOrder | null } = await res.json();
        setTrucks(found.trucks);
        setCounts((now) => {
          const next: Record<string, number> = type ? { ...now, [type]: 0 } : {};
          for (const t of found.trucks) next[t.vehicle_type] = (next[t.vehicle_type] ?? 0) + 1;
          return next;
        });
        setMine(found.mine);
        setOrder(found.order);
        // Keep the open card's distance current; a truck that left the list is no longer free.
        setSelected((open) => open && (found.trucks.find((t) => t.id === open.id) ?? open));
        setOffline(false);
      } catch {
        if (!abort.signal.aborted) setOffline(true);
      }
      if (!abort.signal.aborted) for (const done of loaded.current.splice(0)) done();
    };
    load();
    const timer = setInterval(load, REFRESH_MS);
    document.addEventListener("visibilitychange", load);
    return () => {
      abort.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, [point, type, asked]);

  // Right after a type is chosen, the list still holds every type.
  const visible = trucks?.filter((t) => !type || t.vehicle_type === type) ?? null;
  // A driver the customer knows can be free without being among the nearest that the map shows.
  const selectedNow = selected && (trucks?.find((t) => t.id === selected.id) ?? free?.find((t) => t.id === selected.id));
  const onMap = selectedNow && visible && !visible.some((t) => t.id === selectedNow.id) ? [...visible, selectedNow] : (visible ?? []);
  const select = (id: string) => setSelected(visible?.find((t) => t.id === id) ?? null);

  const size: Size = selected || view.name === "point" ? "fit" : view.name === "home" ? "home" : view.name === "type" && !tall ? "half" : "full";
  const pull = (up: boolean) => {
    if (view.name === "type" && up !== tall) return up || tall ? setTall(up) : show(HOME);
    if (view.name === "type") return up ? undefined : show(HOME);
    if (up && view.name !== "home") return;
    show(up ? { name: "all" } : HOME);
  };

  const alerts = (
    <>
      {notice && <p className="notice">{notice}</p>}
      {offline && <p className="notice">Холболт тасарлаа. Дахин холбогдохыг оролдож байна.</p>}
    </>
  );
  const active = order && order.state !== "expired";
  const orderCard = order && (
    <OrderCard
      key={order.id}
      order={order}
      typeName={typeName(order.vehicle_type)}
      onChanged={reload}
      onAgain={() => show({ name: "order", code: order.vehicle_type })}
    />
  );
  const search = (which: Which, code?: string) => (
    <Search
      key={which}
      which={which}
      open={view.name === "search"}
      near={point}
      onOpen={() => view.name !== "search" && show({ name: "search", which })}
      onClose={() => goBack(code)}
      onPick={pick(which, code)}
      onLocate={() =>
        locate(true, (at) => {
          setPlace(null);
          setPoint(at);
          setChosen(true);
        })
      }
      onMap={() => pointAt(which, code)}
    />
  );
  const list = (
    <>
      {visible === null && !offline && (
        <div className="skeleton" role="status" aria-label="Ойрхон машин хайж байна">
          <span />
          <span />
          <span />
        </div>
      )}
      {visible?.length === 0 && (
        <p className="empty">Одоогоор сул машин алга. {type ? "Өөр төрөл сонгох эсвэл хэдэн" : "Хэдэн"} минутын дараа дахин харна уу.</p>
      )}
      <ul className="trucks">
        {visible?.map((t) => (
          <li key={t.id}>
            <button onClick={() => setSelected(t)}>
              <Photo truck={t} />
              <span className="who">
                <strong>{t.name}</strong>
                <small>{(type ? [t.vehicle_model || typeName(t.vehicle_type)] : [typeName(t.vehicle_type), t.vehicle_model]).filter(Boolean).join(", ")}</small>
                {t.rating && <Rating truck={t} />}
              </span>
              <span className="distance">{distance(t.distance_m)}</span>
            </button>
          </li>
        ))}
      </ul>
    </>
  );

  return (
    <Sheet
      size={size}
      view={selected?.id ?? (view.name === "type" ? view.code : view.name === "search" || view.name === "point" ? view.name + view.which : view.name)}
      onPull={selected || ["search", "point", "order"].includes(view.name) ? null : pull}
      map={
        <>
          <Map
            start={SUKHBAATAR_SQUARE}
            moveTo={moveTo}
            trucks={onMap}
            mine={mine}
            trip={trip}
            selected={selected?.id ?? null}
            onMove={moved}
            onSelect={select}
          />
          <Brand />
          {ONLINE_DEMO && <p className="demo-mark">Туршилт: жолооч нар зохиомол</p>}
          <AccountButton />
          {holds !== "nothing" && (
            <div className="pin" aria-hidden="true">
              <span>{view.name === "point" && view.which === "to" ? "Энд буулгана" : "Ачаа энд"}</span>
            </div>
          )}
          <button className="locate" onClick={() => locate(true)} aria-label="Миний байршил">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="12" cy="12" r="4" />
              <path d="M12 2v4M12 18v4M2 12h4M18 12h4" />
            </svg>
          </button>
        </>
      }
    >
      {selected ? (
        <TruckDetail
          key={selected.id}
          truck={selectedNow ?? selected}
          free={!trucks || Boolean(selectedNow)}
          saved={known.some((d) => d.id === selected.id && d.saved)}
          onSave={(saved) => save(selected, saved)}
          onCalled={() => called(selected)}
          typeName={typeName(selected.vehicle_type)}
          price={showPrice(estimate(types.find((t) => t.code === selected.vehicle_type)))}
          to={to}
          pickup={point}
          place={place?.label}
          onClose={() => setSelected(null)}
        />
      ) : view.name === "point" ? (
        <>
          <BackTitle
            title={view.which === "to" ? "Хаана буулгах вэ?" : "Хаанаас ачих вэ?"}
            detail="Газрын зургийг хөдөлгөж цэгээ тавина уу"
            onBack={() => endPoint(view.which, view.code, false)}
          />
          <button className="primary" onClick={() => endPoint(view.which, view.code, true)}>
            {view.which === "to" ? "Энд буулгана" : "Эндээс ачна"}
          </button>
        </>
      ) : view.name === "order" ? (
        <>
          <BackTitle title={`Захиалга: ${typeName(view.code)}`} onBack={() => show({ name: "type", code: view.code })} />
          <OrderForm
            type={types.find((t) => t.code === view.code)!}
            from={pickup}
            to={to}
            distance={found?.metres ?? null}
            draft={draft}
            onDraft={setDraft}
            onEdit={(which) => show({ name: "search", which, code: view.code })}
            onSent={async () => {
              await reload();
              setDraft(EMPTY);
              setTo(null);
              setMoveTo({ ...point });
              setPlace(null);
              setChosen(false);
              show(HOME);
            }}
          />
        </>
      ) : view.name === "home" || view.name === "search" ? (
        <>
          {view.name === "home" && orderCard}
          {/* One search bar: it asks for the start, then the destination. It keeps its place in the tree, so tapping it keeps the keyboard. */}
          <div className="islands">
            {chosen && (view.name === "home" || (view.which === "to" && !view.code)) && (
              <Stops from={pickup!} to={view.name === "home" ? to : null} way={found} onEdit={(which) => show({ name: "search", which })} />
            )}
            {view.name === "search" ? search(view.which, view.code) : !chosen ? search("from") : !to && search("to")}
          </div>
          {view.name === "home" && (
            <>
              {mine && <MyTruckCard truck={mine} typeName={typeName(mine.vehicle_type)} />}
              {alerts}
              <TypeTiles types={types} counts={counts} onType={(code) => show({ name: "type", code })} onAll={() => show({ name: "all" })} />
              <KnownLink known={known} free={free} onClick={() => show({ name: "known" })} />
              <AdsLink />
              <RateJob typeName={typeName} />
              <div className="wide-only">
                <h1 className="count-title">Танд ойрхон</h1>
                {list}
                <Links />
              </div>
            </>
          )}
        </>
      ) : view.name === "known" ? (
        <>
          <BackTitle title="Миний жолооч нар" onBack={() => show(HOME)} />
          <KnownList known={known} free={free} failed={failed} typeName={typeName} distance={distance} onOpen={setSelected} onSave={save} onClear={clear} />
        </>
      ) : view.name === "all" ? (
        <>
          <BackTitle title="Бүх машин" onBack={() => show(HOME)} />
          {alerts}
          <AllTypes types={types} counts={counts} onType={(code) => show({ name: "type", code })} />
          <Links />
        </>
      ) : (
        <>
          <BackTitle
            title={typeName(type)}
            detail={types.find((t) => t.code === type)?.description}
            count={visible?.length}
            onBack={() => show(HOME)}
          />
          {mine && <MyTruckCard truck={mine} typeName={typeName(mine.vehicle_type)} />}
          {active ? orderCard : <OrderOffer type={types.find((t) => t.code === type)!} onClick={() => show({ name: "order", code: type })} />}
          {alerts}
          {list}
        </>
      )}
    </Sheet>
  );
}

/** The places chosen so far, each of which can be changed. */
function Stops({ from, to, way, onEdit }: { from: Place; to: Place | null; way: { path: Point[] | null; metres: number } | null; onEdit: (which: Which) => void }) {
  const fromName = useName(from);
  const toName = useName(to);
  return (
    <div className="stops">
      <Stop title="Хаанаас" name={fromName || ON_MAP} onClick={() => onEdit("from")} />
      {to && <Stop title="Хаашаа" name={toName || ON_MAP} onClick={() => onEdit("to")} />}
      {to && (
        <p>
          {way && !way.path ? "Ойролцоогоор" : "Замын урт"} <b>{way ? km(way.metres) : "…"}</b>
        </p>
      )}
    </div>
  );
}

const Links = () => (
  <footer>
    <a href="/zar">Ачааны зар</a>
    <a href="/jolooch">Жолооч болох</a>
    <a href="/nuutslal">Нууцлал</a>
  </footer>
);

/** To the cargo ads for trips out of the city on a later day. */
const AdsLink = () => (
  <a className="ads-link" href="/zar">
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M9 15h6M13 13l2 2-2 2" />
    </svg>
    <span className="who">
      <strong>Орон нутаг руу ачаа явуулах</strong>
      <small>Өдрөө сонгоод зар оруулна</small>
    </span>
  </a>
);

function BackTitle({ title, detail, count, onBack }: { title: string; detail?: string; count?: number; onBack: () => void }) {
  return (
    <header className="back-title">
      <button onClick={onBack} aria-label="Буцах">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M19 12H5M11 6l-6 6 6 6" />
        </svg>
      </button>
      <div>
        <h1>{title}</h1>
        {detail && <p>{detail}</p>}
      </div>
      {!!count && <span className="free-count">{count} сул</span>}
    </header>
  );
}

/** Leads to sign-in. Calling works without it. */
function AccountButton() {
  const [name, setName] = useState<string | null>(null);
  useEffect(() => setName(localStorage.getItem(NAME_KEY)), []);
  return (
    <a className="account-button" href="/nevtreh" aria-label={name === null ? undefined : "Миний бүртгэл"}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="8" r="4" />
        <path d="M4.5 20.5c.8-4 3.7-6 7.5-6s6.7 2 7.5 6" />
      </svg>
      <span>{name === null ? "Нэвтрэх" : name || "Миний бүртгэл"}</span>
    </a>
  );
}

const freeText = (count: number) => (count ? `${count} сул` : "Одоо алга");
const TypePhoto = ({ code }: { code: string }) => (
  // eslint-disable-next-line @next/next/no-img-element
  <img src={`/trucks/${truckModel(code)}-photo.webp`} alt="" />
);

function TypeTiles({ types, counts, onType, onAll }: { types: VehicleType[]; counts: Record<string, number> | null; onType: (code: string) => void; onAll: () => void }) {
  return (
    <div className="tiles">
      {commonTypes(types).map((t) => (
        <button key={t.code} onClick={() => onType(t.code)}>
          <TypePhoto code={t.code} />
          <strong>{t.name}</strong>
          <small className={counts?.[t.code] ? "some" : undefined}>{counts ? freeText(counts[t.code] ?? 0) : "…"}</small>
          <small>{shortPrice(estimate(t)) || "Үнэ тохирно"}</small>
        </button>
      ))}
      <button className="all" onClick={onAll}>
        <span className="grid-icon" aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
        </span>
        <strong>Бүгд</strong>
        <small>Ангиллаар</small>
      </button>
    </div>
  );
}

function AllTypes({ types, counts, onType }: { types: VehicleType[]; counts: Record<string, number> | null; onType: (code: string) => void }) {
  return groupTypes(types).map((group) => (
    <section className="group" key={group.name}>
      <h2>{group.name}</h2>
      <ul>
        {group.types.map((t) => (
          <li key={t.code}>
            <button onClick={() => onType(t.code)}>
              <TypePhoto code={t.code} />
              <span className="who">
                <strong>{t.name}</strong>
                {t.description && <small className="wrap">{t.description}</small>}
                {t.price_from !== null && <small>{showPrice(estimate(t))}</small>}
              </span>
              <span className={counts?.[t.code] ? "free-count" : "free-count none"}>{counts ? freeText(counts[t.code] ?? 0) : "…"}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  ));
}

const HANDLE = 28;

/**
 * The map with a sheet over its lower part; beside it on wide screens. The sheet is as tall as its size asks,
 * and the map ends where the sheet begins, except under a full sheet, which only visits.
 */
function Sheet({ size, view, map, onPull, children }: { size: Size; view: string; map: ReactNode; onPull: ((up: boolean) => void) | null; children: ReactNode }) {
  const [content, setContent] = useState(212);
  const [below, setBelow] = useState("240px"); // how much of the screen the map leaves to the sheet
  const [drag, setDrag] = useState<number | null>(null);
  const inner = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const from = useRef(0);
  const swiped = useRef(false);

  useEffect(() => {
    const watch = new ResizeObserver(() => setContent(Math.ceil(inner.current!.offsetHeight)));
    watch.observe(inner.current!);
    return () => watch.disconnect();
  }, []);
  useEffect(() => {
    body.current!.scrollTop = 0;
  }, [view]);

  const whole = content + HANDLE;
  const height = { home: `min(${whole}px, 64dvh)`, half: "56dvh", fit: `min(${whole}px, 82dvh)`, full: "calc(100dvh - 64px - env(safe-area-inset-top))" }[size];
  useEffect(() => {
    if (size !== "full") setBelow(`min(${height}, 64dvh)`);
  }, [size, height]);

  return (
    <main className="finder" style={{ "--sheet": height, "--below": below, "--drag": `${drag ?? 0}px` } as CSSProperties}>
      <div className="map-area">{map}</div>
      <section className={drag === null ? `sheet ${size}` : `sheet ${size} dragged`}>
        {onPull ? (
          <button
            className="handle"
            aria-label={size === "full" ? "Самбарыг багасгах" : "Самбарыг томруулах"}
            onPointerDown={(e) => {
              from.current = e.clientY;
              swiped.current = false;
              e.currentTarget.setPointerCapture(e.pointerId);
              setDrag(0);
            }}
            onPointerMove={(e) => {
              if (drag !== null) setDrag(e.clientY - from.current);
            }}
            onPointerUp={(e) => {
              const moved = e.clientY - from.current;
              swiped.current = Math.abs(moved) > 8;
              setDrag(null);
              if (Math.abs(moved) > 40) onPull(moved < 0);
            }}
            onPointerCancel={() => setDrag(null)}
            onClick={() => {
              // A swipe also ends in a click; it has already been handled.
              if (!swiped.current) onPull(size !== "full");
              swiped.current = false;
            }}
          />
        ) : (
          <div className="handle still" />
        )}
        <div className="sheet-body" ref={body}>
          <div className="sheet-content" ref={inner}>
            {children}
          </div>
        </div>
      </section>
    </main>
  );
}

function Rating({ truck }: { truck: Truck }) {
  return (
    <span className="rating" aria-label={`Үнэлгээ ${Number(truck.rating).toFixed(1)}, ${truck.ratings} хүн`}>
      <span aria-hidden="true">★</span> {Number(truck.rating).toFixed(1)} <small>({truck.ratings})</small>
    </span>
  );
}

const PhoneIcon = () => (
  <svg className="phone" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M6.6 10.8a15 15 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.6 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1.02z" />
  </svg>
);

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

function Photo({ truck }: { truck: Pick<Truck, "vehicle_type" | "photo"> }) {
  // Driver photos are already small uploads, so they are served as they are.
  // eslint-disable-next-line @next/next/no-img-element
  return <img className="photo" src={truck.photo ?? `/trucks/${truckModel(truck.vehicle_type)}-photo.webp`} alt="" />;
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
      {!ONLINE_DEMO && (
        <a className="call" href={`tel:${truck.phone}`}>
          <PhoneIcon />
          Залгах
        </a>
      )}
    </div>
  );
}

function TruckDetail({
  truck,
  free,
  saved,
  onSave,
  onCalled,
  typeName,
  price,
  to,
  pickup,
  place,
  onClose,
}: {
  truck: Truck;
  free: boolean;
  saved: boolean;
  onSave: (saved: boolean) => void;
  onCalled: () => void;
  typeName: string;
  price: string;
  to: Place | null;
  pickup: Point;
  place?: string;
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
      onCalled();
      if (!ONLINE_DEMO) location.href = `tel:${body.phone}`;
    } catch (e) {
      setError(CALL_ERRORS[(e as Error).message] ?? "Холбогдож чадсангүй. Дахин оролдоно уу.");
    } finally {
      setBusy(false);
    }
  };

  const link = ({ lat, lng }: Point) => `https://maps.google.com/?q=${lat.toFixed(6)},${lng.toFixed(6)}`;
  const sms = [`Ачаа авах газар: ${[place, link(pickup)].filter(Boolean).join(", ")}`, to && `Буулгах газар: ${[to.label, link(to.at)].filter(Boolean).join(", ")}`, note.trim()].filter(Boolean).join("\n");

  return (
    <div className="detail">
      <div className="detail-top">
        <button className="back" onClick={onClose}>
          ← Бусад машин
        </button>
        <SaveButton saved={saved} onSave={onSave} />
      </div>
      <div className="head">
        <Photo truck={truck} />
        <div>
          <h2 ref={heading} tabIndex={-1}>
            {truck.name}
          </h2>
          <p>{[typeName, truck.vehicle_model].filter(Boolean).join(", ")}</p>
          {truck.rating && <Rating truck={truck} />}
        </div>
      </div>
      <p className={free ? "state free" : "state"}>
        <b>{free ? "Одоо сул" : "Одоо сул биш"}</b>
        <span>Танаас {distance(truck.distance_m)} зайд</span>
      </p>
      <Tags truck={truck} explain />
      {!free && !contact && !error && <p className="notice">{CALL_ERRORS.not_available}</p>}
      {error && <p className="notice">{error}</p>}
      {contact && ONLINE_DEMO ? (
        <p className="notice">
          Туршилтын хувилбар тул утас руу залгахгүй. Жинхэнэ хувилбарт энд жолоочийн дугаар гарч, шууд залгана. 20 секундийн дараа
          жолооч &quot;тохирсон&quot; болж, нүүр хэсэгт харагдана.
        </p>
      ) : contact ? (
        <>
          <a className="primary" href={`tel:${contact.phone}`}>
            <PhoneIcon />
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
            <PhoneIcon />
            {busy ? "Түр хүлээнэ үү…" : "Залгах"}
          </button>
          <p className="hint">
            {price && <>Баримжаа үнэ {price}. </>}Үнэ, цагаа жолоочтой шууд ярьж тохирно.
          </p>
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
