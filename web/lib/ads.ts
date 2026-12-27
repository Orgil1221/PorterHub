import type { Ad } from "./types";

export const CAPITAL = "Улаанбаатар";
/** Where a cargo ad can start or end: the capital and the 21 provinces. */
export const PLACES = [
  CAPITAL, "Архангай", "Баян-Өлгий", "Баянхонгор", "Булган", "Говь-Алтай", "Говьсүмбэр", "Дархан-Уул", "Дорноговь", "Дорнод", "Дундговь",
  "Завхан", "Орхон", "Өвөрхангай", "Өмнөговь", "Сүхбаатар", "Сэлэнгэ", "Төв", "Увс", "Ховд", "Хөвсгөл", "Хэнтий",
];
export const MAX_DAYS_AHEAD = 90;

/** A day in Ulaanbaatar as 2027-01-02, some days from today. */
export const dayFromNow = (days: number) =>
  new Date(Date.now() + days * 86_400_000).toLocaleDateString("sv-SE", { timeZone: "Asia/Ulaanbaatar" });

const WEEKDAYS = ["Ням", "Даваа", "Мягмар", "Лхагва", "Пүрэв", "Баасан", "Бямба"];
export function dayText(day: string) {
  if (day === dayFromNow(0)) return "Өнөөдөр";
  if (day === dayFromNow(1)) return "Маргааш";
  const date = new Date(`${day}T00:00:00Z`);
  return `${date.getUTCMonth() + 1}-р сарын ${date.getUTCDate()}, ${WEEKDAYS[date.getUTCDay()]}`;
}

export const priceText = (price: number | null) => (price ? `${String(price).replace(/\B(?=(\d{3})+$)/g, "\u00a0")}\u00a0₮` : "Үнэ тохирно");
export const routeText = (ad: Pick<Ad, "from_place" | "to_place">) => `${ad.from_place} → ${ad.to_place}`;
/** The exact places, when given: "Баянзүрх, 13-р хороолол → Хонгор сум". */
export const detailText = (ad: Pick<Ad, "from_detail" | "to_detail">) => [ad.from_detail, ad.to_detail].filter(Boolean).join(" → ");
