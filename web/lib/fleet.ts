import type { VehicleType } from "./types";

/** The types customers ask for most, with their own buttons on the first screen. The rest are behind "Бүгд". */
const COMMON = ["porter", "bongo", "amjirgaa"];

const GROUPS = [
  { name: "Бага овор", codes: ["amjirgaa", "porter", "bongo"] },
  { name: "Дунд овор", codes: ["mayati", "kran"] },
  { name: "Том овор", codes: ["tonn5", "samosval", "shlanz"] },
];

export const commonTypes = (types: VehicleType[]) => {
  const common = types.filter((t) => t.active && COMMON.includes(t.code));
  return common.length ? common : types.filter((t) => t.active).slice(0, 3);
};

/** Active types by size. Types an admin added that belong to no group come last. */
export function groupTypes(types: VehicleType[]): { name: string; types: VehicleType[] }[] {
  const active = types.filter((t) => t.active);
  const known = GROUPS.flatMap((g) => g.codes);
  return [
    ...GROUPS.map((g) => ({ name: g.name, types: active.filter((t) => g.codes.includes(t.code)) })),
    { name: "Бусад", types: active.filter((t) => !known.includes(t.code)) },
  ].filter((g) => g.types.length);
}
