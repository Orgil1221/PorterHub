import type { Truck } from "./types";

/**
 * Drivers this customer called or saved. Customers have no account, and the server forgets who called whom after 30 days,
 * so the list is kept only in their browser. It holds no phone number: that is asked for again with each call.
 */
export type Known = Pick<Truck, "id" | "name" | "vehicle_type" | "vehicle_model"> & {
  saved: boolean;
  /** When they last called or agreed, in ms. Null for a driver who was only saved. */
  called: number | null;
};

export const KNOWN_LIMIT = 40;
const KEY = "known-drivers";

/** Whatever is of use to the customer; an unsaved driver who was never called is not. */
export const listed = (d: Known) => d.saved || d.called !== null;

export function readKnown(): Known[] {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(kept) ? kept.filter((d) => typeof d?.id === "string" && listed(d)) : [];
  } catch {
    return []; // storage is blocked or was tampered with
  }
}

/** Keeps the list short: the calls longest ago go first, saved drivers last. */
export function writeKnown(all: Known[]): Known[] {
  const kept = [...all].sort((a, b) => Number(b.saved) - Number(a.saved) || (b.called ?? 0) - (a.called ?? 0)).slice(0, KNOWN_LIMIT);
  try {
    localStorage.setItem(KEY, JSON.stringify(kept.filter(listed)));
  } catch {
    // Private windows may refuse; the list then lasts until the page closes.
  }
  return kept;
}
