"use client";

import { useEffect, useRef, useState } from "react";
import type { Point } from "./map-view";
import type { Results } from "./hihi";

const PROMPTS = {
  from: ["Хаанаас зөөвөрлөх вэ?", "Хаанаас тээвэрлэх вэ?"],
  to: ["Хаашаа хүргэх вэ?"],
};
/** Shown for a point the customer put on the map, when it has no name. */
export const ON_MAP = "Зураг дээрх цэг";
const PROMPT_MS = 4000;
const TYPING_MS = 300; // each question to HiHi counts, so wait for a pause in typing
const SHORTEST = 2;

export type Place = { label: string; at: Point };
type State = { text: string; results: Results | null; failed: boolean };
const NOTHING: State = { text: "", results: null, failed: false };

/** The search island, for where the cargo is or where it goes. It is one field: tapping it opens the results below it, in the same sheet. */
export function Search({
  which,
  open,
  place,
  near,
  onOpen,
  onClose,
  onPick,
  onLocate,
  onMap,
}: {
  which: "from" | "to";
  open: boolean;
  place: Place | null;
  near: Point;
  onOpen: () => void;
  onClose: () => void;
  onPick: (place: Place | null) => void;
  onLocate: () => void;
  /** The person would rather point at the place on the map. */
  onMap: () => void;
}) {
  const [text, setText] = useState("");
  const [state, setState] = useState(NOTHING);
  const [active, setActive] = useState(-1);
  const input = useRef<HTMLInputElement>(null);
  const session = useRef("");
  const nearby = useRef(near);
  useEffect(() => {
    nearby.current = near;
  }, [near]);

  const wanted = text.trim();
  const ready = wanted.length >= SHORTEST;
  const places = ready ? (state.results?.places ?? []) : [];
  const waiting = ready && state.text !== wanted;

  useEffect(() => {
    if (!open || !ready) return;
    const abort = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const { newSession, suggest } = await import("./hihi");
        session.current ||= newSession();
        const results = await suggest(wanted, nearby.current, session.current, abort.signal);
        if (!abort.signal.aborted) setState({ text: wanted, results, failed: false });
      } catch (error) {
        if (abort.signal.aborted) return;
        console.warn(error);
        setState({ text: wanted, results: null, failed: true });
      }
      setActive(-1);
    }, TYPING_MS);
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [open, ready, wanted]);

  const finish = () => {
    session.current = "";
    setText("");
    setState(NOTHING);
    setActive(-1);
    input.current?.blur();
  };
  const pick = (found: Place) => {
    finish();
    onPick(found);
  };
  const close = () => {
    finish();
    onClose();
  };

  const submit = async () => {
    const chosen = places[Math.max(active, 0)];
    if (chosen && !waiting) return pick(chosen);
    if (!ready || waiting) return;
    // Nothing suggested: read it as a full address, once, because the person asked.
    try {
      const { findAddress, newSession } = await import("./hihi");
      session.current ||= newSession();
      const results = await findAddress(wanted, nearby.current, session.current);
      setState({ text: wanted, results, failed: false });
    } catch {
      setState({ text: wanted, results: null, failed: true });
    }
  };

  return (
    <div className="search" role="search">
      <form
        className={open ? "island open" : "island"}
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        {open ? (
          <button type="button" className="island-icon" onClick={close} aria-label="Хайлтыг хаах">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M19 12H5M11 6l-6 6 6 6" />
            </svg>
          </button>
        ) : (
          <span className="island-icon">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="11" cy="11" r="6.5" />
              <path d="m16 16 4.5 4.5" />
            </svg>
          </span>
        )}
        <span className="island-field">
          <input
            ref={input}
            autoFocus={open}
            value={open ? text : (place ? place.label || ON_MAP : "")}
            onChange={(e) => setText(e.target.value)}
            onFocus={onOpen}
            onKeyDown={(e) => {
              if (e.key === "Escape") close();
              if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
              e.preventDefault();
              if (places.length) setActive((a) => (e.key === "ArrowDown" ? (a + 1) % places.length : a <= 0 ? places.length - 1 : a - 1));
            }}
            role="combobox"
            aria-label={which === "from" ? "Хаанаас тээвэрлэх вэ?" : "Хаашаа хүргэх вэ?"}
            aria-expanded={open}
            aria-controls="found-places"
            aria-autocomplete="list"
            aria-activedescendant={active >= 0 ? `place-${active}` : undefined}
            enterKeyHint="search"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            maxLength={100}
          />
          {(open ? !text : !place) && <Prompt texts={PROMPTS[which]} still={open} />}
        </span>
        {(open ? text : place) && (
          <button
            type="button"
            className="island-icon"
            aria-label="Арилгах"
            onClick={() => {
              if (!open) return onPick(null);
              setText("");
              input.current?.focus();
            }}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="m7 7 10 10M17 7 7 17" />
            </svg>
          </button>
        )}
      </form>

      {open && (
        <div className="found">
          {!ready && (
            <ul>
              {which === "from" && (
                <li>
                  <Row
                    icon="M12 3v3M12 18v3M3 12h3M18 12h3M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8"
                    label="Миний байршил"
                    detail="Одоо байгаа газраас ачина"
                    onClick={() => {
                      close();
                      onLocate();
                    }}
                  />
                </li>
              )}
              <li>
                <Row
                  icon="M4 6l5-2 6 2 5-2v14l-5 2-6-2-5 2zM9 4v14M15 6v14"
                  label="Газрын зураг дээр сонгох"
                  detail="Зургийг хөдөлгөж цэгээ тавина"
                  onClick={() => {
                    finish();
                    onMap();
                  }}
                />
              </li>
            </ul>
          )}
          {waiting && !places.length && (
            <div className="skeleton" role="status" aria-label="Хайж байна">
              <span />
              <span />
              <span />
            </div>
          )}
          <ul id="found-places" role="listbox" aria-label="Олдсон газар" className={waiting ? "old" : undefined}>
            {places.map((p, i) => (
              <li key={p.id} id={`place-${i}`} role="option" aria-selected={i === active}>
                <Row icon="M12 21s7-6.2 7-11.5a7 7 0 1 0-14 0C5 14.8 12 21 12 21zM12 7.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5" label={p.label} detail={p.detail} onClick={() => pick(p)} />
              </li>
            ))}
          </ul>
          {!waiting && ready && state.failed && <p className="notice">Хайлт түр ажиллахгүй байна. Газрын зургийг хөдөлгөж цэгээ тавина уу.</p>}
          {!waiting && ready && !state.failed && !places.length && (
            <p className="empty">Улаанбаатараас олдсонгүй. Өөрөөр бичиж үзэх эсвэл газрын зураг дээр цэгээ тавина уу.</p>
          )}
          {places.length > 0 && (
            <p className="credits">
              {state.results?.credits.map((c) =>
                c.url ? (
                  <a key={c.id} href={c.url} target="_blank" rel="noreferrer">
                    {c.text}
                  </a>
                ) : (
                  <span key={c.id}>{c.text}</span>
                ),
              )}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/** The two ways to ask the question take turns until someone starts typing. */
function Prompt({ texts, still }: { texts: string[]; still: boolean }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (still || texts.length < 2) return;
    const timer = setInterval(() => setN((i) => (i + 1) % texts.length), PROMPT_MS);
    return () => clearInterval(timer);
  }, [texts, still]);
  return (
    <span className="prompt" key={n} aria-hidden="true">
      {texts[n]}
    </span>
  );
}

function Row({ icon, label, detail, onClick }: { icon: string; label: string; detail: string; onClick: () => void }) {
  return (
    <button type="button" className="found-row" onClick={onClick}>
      <span className="found-icon">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d={icon} />
        </svg>
      </span>
      <span className="who">
        <strong>{label}</strong>
        {detail && <small>{detail}</small>}
      </span>
    </button>
  );
}
