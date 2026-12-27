// Draws the 3D trucks shown on the maps: `npm run trucks` writes public/trucks/*.webp, `npm run trucks -- kran` only that one.
// The driver app gets its own copy in driver/assets/trucks, and there each truck also with boxes on its bed: *-full.webp.
// Each picture is a sheet of the same model turned in steps, so a phone only shows images and stays smooth with many trucks.
// Lengths are in metres, from the makers' published dimensions; the shapes are our own, without badges.
// In a model, x points forward from the front bumper (0 to -length), y to the left, z up.
import { copyFile, mkdir } from "node:fs/promises";
import { basename } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const FRAMES = 48; // keep in step with components/map.tsx
const COLUMNS = 8;
const SIZE = 144; // pixels of one frame
/** Metres across one frame. Longer trucks look larger, but by less than they are, so that all of them can be seen and tapped. */
const spanOf = (length) => Math.max(7.4 * (length / 5.1) ** 0.6, length * 1.17);
const GROUND = 0.56; // height of the truck's place on the road within a frame, from the top
const FINE = 4; // drawn this many times larger, then reduced
const radians = (degrees) => (degrees * Math.PI) / 180;
const MAP_VIEW = { size: SIZE, tilt: radians(50), ground: GROUND }; // tilt: how far above the horizon we look from
// For the map tilted by about 55 degrees (components/map-hihi.ts). It shortens north-south itself, so the truck is simply turned.
const TILTED_VIEW = { ...MAP_VIEW, tilt: radians(35), slanted: true };
const PORTRAIT = { size: 320, tilt: radians(24), ground: 0.66 }; // the picture in lists; each truck fills it

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const GLASS = { rgb: hex("#1b2735"), shine: 0.9 };
const RUBBER = { rgb: hex("#1d1f23"), shine: 0 };
const RIM = { rgb: hex("#c3c9d1"), shine: 0.3 };
const DARK = { rgb: hex("#2b2e34"), shine: 0 };
const LAMP = { rgb: hex("#f4f7fb"), shine: 0.8 };
const AMBER = { rgb: hex("#ff9d1f"), shine: 0.3 };
const RED = { rgb: hex("#d3261d"), shine: 0.3 };
const paint = (h, shine = 0.35) => ({ rgb: hex(h), shine });
const shade = (m, k) => ({ ...m, rgb: m.rgb.map((c) => c * k) });

/** A list of triangles: [three points, material or (point, normal) => material]. */
class Model {
  triangles = [];
  /** `loaded`: with boxes on the bed. */
  constructor(loaded) {
    this.loaded = loaded;
  }
  add(a, b, c, material) {
    this.triangles.push([[a, b, c], material]);
  }
  quad(a, b, c, d, material) {
    this.add(a, b, c, material);
    this.add(a, c, d, material);
  }
  box(x0, x1, y0, y1, z0, z1, m) {
    const p = (i, j, k) => [i ? x1 : x0, j ? y1 : y0, k ? z1 : z0];
    this.quad(p(0, 0, 0), p(1, 0, 0), p(1, 1, 0), p(0, 1, 0), m);
    this.quad(p(0, 0, 1), p(1, 0, 1), p(1, 1, 1), p(0, 1, 1), m);
    this.quad(p(0, 0, 0), p(1, 0, 0), p(1, 0, 1), p(0, 0, 1), m);
    this.quad(p(0, 1, 0), p(1, 1, 0), p(1, 1, 1), p(0, 1, 1), m);
    this.quad(p(0, 0, 0), p(0, 1, 0), p(0, 1, 1), p(0, 0, 1), m);
    this.quad(p(1, 0, 0), p(1, 1, 0), p(1, 1, 1), p(1, 0, 1), m);
  }
  wheel(x, y, r, width) {
    const side = Math.sign(y);
    const n = 28;
    for (let i = 0; i < n; i++) {
      const [a, b] = [i, i + 1].map((k) => (k / n) * 2 * Math.PI);
      const at = (t, radius, yy) => [x + Math.cos(t) * radius, yy, r + Math.sin(t) * radius];
      const [inner, outer] = [y - (side * width) / 2, y + (side * width) / 2];
      this.quad(at(a, r, inner), at(b, r, inner), at(b, r, outer), at(a, r, outer), RUBBER);
      this.quad(at(a, r, outer), at(b, r, outer), at(b, r * 0.62, outer), at(a, r * 0.62, outer), RUBBER);
      this.add(at(a, r * 0.62, outer), at(b, r * 0.62, outer), [x, outer - side * 0.05, r], i % 4 < 2 ? RIM : shade(RIM, 0.45));
    }
  }
  /** A cab: its side outline swept across the truck, narrower towards the roof, with softened edges. */
  cab(outline, halfWidth, roofHalfWidth, material) {
    const top = Math.max(...outline.map((p) => p[1]));
    const waist = top * 0.56;
    const center = [0, 1].map((i) => outline.reduce((sum, p) => sum + p[i], 0) / outline.length);
    const ring = ([across, inset]) =>
      outline.map(([x, z]) => {
        const long = Math.hypot(x - center[0], z - center[1]);
        const k = 1 - inset / long;
        const [px, pz] = [center[0] + (x - center[0]) * k, center[1] + (z - center[1]) * k];
        const width = halfWidth - (halfWidth - roofHalfWidth) * Math.max(0, (pz - waist) / (top - waist)) ** 1.3;
        return [px, across * width, pz];
      });
    const half = [[0, 0], [0.8, 0], [0.9, 0.015], [0.96, 0.05], [1, 0.12]];
    const rings = [...half.slice(1).reverse().map(([a, i]) => [-a, i]), ...half].map(ring);
    for (let r = 0; r + 1 < rings.length; r++) {
      outline.forEach((_, i) => {
        const j = (i + 1) % outline.length;
        this.quad(rings[r][i], rings[r][j], rings[r + 1][j], rings[r + 1][i], material);
      });
    }
    for (const end of [rings[0], rings.at(-1)]) {
      const middle = [center[0], end.reduce((sum, p) => sum + p[1], 0) / end.length, center[1]];
      end.forEach((p, i) => this.add(p, end[(i + 1) % end.length], middle, material));
    }
  }
}

const inside = (polygon, x, z) =>
  polygon.reduce((hit, [xi, zi], i) => {
    const [xj, zj] = polygon.at(i - 1);
    return zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi ? !hit : hit;
  }, false);

/** Colours of a cab by place on its surface: windows, lamps, grille, bumper, door gaps. */
const cabSkin = ({ body, window, lamps, front, glassTop, glassLow, half, door }) => ([x, y, z], n) => {
  const side = Math.abs(y);
  if (Math.abs(n[1]) > 0.75) {
    if (inside(window, x, z)) return GLASS;
    if (z < 1.2 && Math.hypot(x - door.wheel, z - (door.at ?? 0.35)) < (door.arch ?? 0.47)) return DARK;
    if (door.gaps.some((g) => Math.abs(x - g) < 0.016) && z > 0.6 && z < glassTop) return shade(body, 0.5);
    if (Math.abs(z - glassLow + 0.12) < 0.018) return shade(body, 0.7);
    return body;
  }
  if (n[0] > 0.3 && x > front - 1.25) {
    if (z > glassLow && z < glassTop && side < half * 0.84) return GLASS;
    if (z > lamps[0] && z < lamps[1] && side > half * 0.64 && side < half * 0.95) return z > lamps[1] - 0.07 ? AMBER : LAMP;
    if (z < 0.76 && z > 0.6 && side < half * 0.6) return DARK;
    if (Math.abs(z - glassLow + 0.1) < 0.02 && side < half * 0.8) return shade(body, 0.6);
    if (Math.abs(z - 0.8) < 0.014) return shade(body, 0.55);
  }
  return body;
};

const CARTONS = ["#cf9a5b", "#b9824a", "#dcb27a"].map((h) => paint(h, 0.05));
const TAPE = paint("#f0dfbd", 0.2);
// One group of boxes: along the bed and across it as parts of 1, and how far each stands above the bed's walls.
const GROUP = [
  [0.02, 0.34, 0.03, 0.55, 0.66], [0.04, 0.32, 0.58, 0.96, 0.4],
  [0.37, 0.64, 0.06, 0.44, 0.34], [0.36, 0.67, 0.47, 0.97, 0.56],
  [0.7, 0.97, 0.05, 0.62, 0.48], [0.71, 0.93, 0.66, 0.95, 0.26],
];
/** Large taped boxes that stand out above the walls, so that a loaded truck is recognised at the size of a map marker. */
function cargo(model, { from, to, half, floor, wall }) {
  const scale = half / 0.87;
  const groups = Math.max(1, Math.round((from - to) / (3 * scale)));
  const step = (from - to) / groups;
  const wide = (half - 0.06) * 2;
  for (let g = 0; g < groups; g++) {
    GROUP.forEach(([a, b, c, d, high], i) => {
      const [x0, x1] = [from - 0.05 - (g + b) * step, from - 0.05 - (g + a) * step];
      const [y0, y1] = [c, d].map((k) => (g % 2 ? 1 - k : k) * wide - wide / 2).sort((p, q) => p - q);
      const top = wall + high * scale;
      const m = CARTONS[(i + g) % CARTONS.length];
      const line = 0.03 * scale;
      model.box(Math.max(x0, to + 0.06), x1, y0, y1, floor, top, ([x, y, z], n) => {
        if (Math.abs(y - (y0 + y1) / 2) < 0.055 * scale && (n[2] > 0.7 || z > top - 0.16 * scale) && Math.abs(n[1]) < 0.7) return TAPE;
        const edges = [x - x0, x1 - x, y - y0, y1 - y, top - z].filter((e) => e < line).length;
        return edges > 1 ? shade(m, 0.72) : m;
      });
    });
  }
}

function flatbed(model, { from, to, half, floor, wall, body, posts, inner }) {
  if (model.loaded) cargo(model, { from, to, half, floor, wall });
  // Ribs on the outside, slats on the floor.
  const ribs = ([x, y, z], n) =>
    n[2] > 0.7 ? shade(body, 1.12) : Math.abs(y) < half - 0.03 && Math.abs(n[1]) > 0.7 ? shade(body, 0.72)
      : Math.abs(((x % 0.62) + 0.62) % 0.62) < 0.035 || Math.abs(z - floor - (wall - floor) / 2) < 0.014 ? shade(body, 0.68) : body;
  model.box(to, from, -half, half, floor - 0.08, floor, ([, y]) => (Math.abs(((y % 0.2) + 0.2) % 0.2) < 0.022 ? shade(inner, 0.72) : inner));
  for (const s of [-1, 1]) model.box(to, from, Math.min(s * half, s * (half - 0.05)), Math.max(s * half, s * (half - 0.05)), floor - 0.06, wall, ribs);
  model.box(to, to + 0.05, -half, half, floor - 0.06, wall, ([, y], n) =>
    n[2] > 0.7 ? shade(body, 1.12) : Math.abs(Math.abs(y) - half * 0.5) < 0.02 ? shade(body, 0.68) : body);
  // The frame behind the cab.
  model.box(from - 0.02, from + 0.05, -half * 0.94, half * 0.94, floor, wall + 0.12, body);
  for (const y of [-0.92, -0.46, 0, 0.46, 0.92]) model.box(from - 0.01, from + 0.04, y * half - 0.03, y * half + 0.03, wall, posts, body);
  model.box(from - 0.01, from + 0.04, -half * 0.94, half * 0.94, posts - 0.06, posts, body);
}

function underneath(model, { length, front, rears, radius, rearRadius, rearWidth = 0.34, half, floor }) {
  model.box(-length + 0.12, -1.8, -0.42, 0.42, 0.42, floor - 0.08, DARK);
  model.box(-rears[0] + 0.75, -front - 0.7, -half * 0.86, half * 0.86, 0.36, floor - 0.12, DARK);
  for (const s of [-1, 1]) {
    model.wheel(-front, s * (half - 0.12), radius, 0.2);
    for (const rear of rears) model.wheel(-rear, s * (half - 0.03 - rearWidth / 2), rearRadius, rearWidth);
    model.box(-length - 0.01, -length + 0.04, s * (half - 0.2) - 0.14, s * (half - 0.2) + 0.14, floor - 0.2, floor - 0.09, RED);
  }
}
const mirrors = (model, x, half, z) => {
  for (const s of [-1, 1]) {
    model.box(x - 0.07, x + 0.05, s * (half + 0.13) - 0.09, s * (half + 0.13) + 0.09, z, z + 0.3, DARK);
    model.box(x - 0.03, x + 0.01, Math.min(s * half * 0.9, s * (half + 0.1)), Math.max(s * half * 0.9, s * (half + 0.1)), z + 0.02, z + 0.06, DARK);
  }
};
const back = (points) => points.map(([x, z]) => [-x, z]);

function porter(loaded) {
  const model = new Model(loaded);
  const body = paint("#1766b5");
  const half = 0.87;
  const outline = back([[0.03, 0.46], [0, 0.6], [0.01, 0.78], [0.05, 0.98], [0.1, 1.12], [0.22, 1.28], [0.55, 1.6], [0.86, 1.86], [1.0, 1.94], [1.24, 1.98], [1.7, 1.97], [1.88, 1.9], [1.96, 1.72], [1.98, 0.5], [1.7, 0.46]]);
  const window = back([[0.55, 1.28], [0.62, 1.42], [0.95, 1.72], [1.14, 1.82], [1.72, 1.82], [1.74, 1.36], [1.2, 1.34]]);
  model.cab(outline, half, 0.72, cabSkin({ body, window, lamps: [0.84, 1.12], front: 0, glassTop: 1.86, glassLow: 1.3, half, door: { wheel: -1.25, gaps: [-0.62, -1.78] } }));
  mirrors(model, -0.5, half, 1.3);
  underneath(model, { length: 5.1, front: 1.25, rears: [3.83], radius: 0.35, rearRadius: 0.31, half, floor: 0.78 });
  flatbed(model, { from: -2.06, to: -5.1, half, floor: 0.78, wall: 1.13, body, posts: 2.0, inner: paint("#6f8fae", 0.05) });
  return { model, length: 5.1 };
}

function bongo(loaded) {
  const model = new Model(loaded);
  const body = paint("#3a8fd6");
  const half = 0.87;
  const outline = back([[0.05, 0.46], [0, 0.58], [0, 0.8], [0.03, 1.0], [0.09, 1.18], [0.2, 1.32], [0.46, 1.64], [0.68, 1.86], [0.84, 1.94], [1.1, 1.97], [1.66, 1.97], [1.84, 1.9], [1.92, 1.72], [1.94, 0.5], [1.7, 0.46]]);
  const window = back([[0.46, 1.3], [0.52, 1.46], [0.8, 1.74], [0.96, 1.82], [1.7, 1.82], [1.72, 1.34], [1.1, 1.3]]);
  model.cab(outline, half, 0.75, cabSkin({ body, window, lamps: [0.92, 1.2], front: 0, glassTop: 1.87, glassLow: 1.33, half, door: { wheel: -1.205, gaps: [-0.55, -1.76] } }));
  mirrors(model, -0.4, half, 1.32);
  underneath(model, { length: 5.125, front: 1.205, rears: [3.82], radius: 0.34, rearRadius: 0.3, half, floor: 0.8 });
  flatbed(model, { from: -2.0, to: -5.125, half, floor: 0.8, wall: 1.155, body, posts: 1.98, inner: paint("#8aa6bf", 0.05) });
  return { model, length: 5.125 };
}

/** The upright cab of the larger trucks, stretched to each one's size. */
function uprightCab(model, { body, half, long, tall, wheel, radius }) {
  const fit = (points) => back(points.map(([x, z]) => [x * long, z * tall]));
  const outline = fit([[0.04, 0.46], [0, 0.6], [0, 1.1], [0.05, 1.3], [0.16, 1.5], [0.36, 2.0], [0.48, 2.14], [0.7, 2.22], [1.4, 2.22], [1.6, 2.14], [1.68, 1.95], [1.7, 0.5], [1.5, 0.46]]);
  const window = fit([[0.36, 1.42], [0.56, 2.0], [0.7, 2.06], [1.4, 2.06], [1.42, 1.42]]);
  const door = { wheel: -wheel, gaps: [-0.28 * long, -1.5 * long], arch: radius + 0.12, at: radius };
  model.cab(outline, half, half * 0.9, cabSkin({ body, window, lamps: [0.82 * tall, 1.06 * tall], front: 0, glassTop: 2.08 * tall, glassLow: 1.42 * tall, half, door }));
  mirrors(model, -0.24 * long, half, 1.5 * tall);
}

/** Japanese kei trucks: about two thirds of a Porter, white, with small single wheels. */
function amjirgaa(loaded) {
  const model = new Model(loaded);
  const body = paint("#e9edf1", 0.2);
  const half = 0.7375;
  const outline = back([[0.03, 0.36], [0, 0.46], [0, 0.74], [0.04, 0.9], [0.14, 1.06], [0.44, 1.56], [0.56, 1.7], [0.74, 1.78], [1.1, 1.78], [1.24, 1.71], [1.3, 1.54], [1.31, 0.4], [1.15, 0.36]]);
  const window = back([[0.36, 1.1], [0.42, 1.24], [0.62, 1.58], [0.72, 1.64], [1.12, 1.64], [1.14, 1.1]]);
  model.cab(outline, half, 0.64, cabSkin({ body, window, lamps: [0.68, 0.88], front: 0, glassTop: 1.68, glassLow: 1.08, half, door: { wheel: -0.62, gaps: [-0.3, -1.2], arch: 0.36, at: 0.27 } }));
  mirrors(model, -0.3, half, 1.12);
  underneath(model, { length: 3.395, front: 0.62, rears: [2.52], radius: 0.27, rearRadius: 0.27, rearWidth: 0.15, half, floor: 0.66 });
  flatbed(model, { from: -1.4, to: -3.395, half, floor: 0.66, wall: 0.945, body, posts: 1.62, inner: paint("#b9c2cb", 0.05) });
  return { model, length: 3.395 };
}

const MIGHTY = { half: 1.04, long: 1.03, tall: 2.345 / 2.22, wheel: 1.15, radius: 0.39 };
function mayati(loaded) {
  const model = new Model(loaded);
  const body = paint("#1a5ea6");
  uprightCab(model, { ...MIGHTY, body });
  underneath(model, { length: 6.21, front: 1.15, rears: [4.55], radius: 0.39, rearRadius: 0.39, half: 1.04, floor: 1.03 });
  flatbed(model, { from: -1.84, to: -6.21, half: 1.04, floor: 1.03, wall: 1.41, body, posts: 2.3, inner: paint("#6f8fae", 0.05) });
  return { model, length: 6.21 };
}

/** The same truck with a crane folded back over its bed. */
function kran(loaded) {
  const model = new Model(loaded);
  const body = paint("#1a5ea6");
  const crane = paint("#f5b301");
  uprightCab(model, { ...MIGHTY, body });
  underneath(model, { length: 6.6, front: 1.15, rears: [4.85], radius: 0.39, rearRadius: 0.39, half: 1.04, floor: 1.03 });
  flatbed(model, { from: -2.65, to: -6.6, half: 1.04, floor: 1.03, wall: 1.41, body, posts: 1.6, inner: paint("#6f8fae", 0.05) });
  model.box(-2.5, -1.95, -0.95, 0.95, 0.8, 1.12, DARK);
  model.box(-2.42, -2.02, -0.26, 0.26, 1.12, 2.5, crane);
  for (const s of [-1, 1]) {
    model.box(-2.36, -2.1, s * 0.98 - 0.1, s * 0.98 + 0.1, 0.4, 1.25, crane); // the legs it stands on
    model.box(-2.42, -2.04, s * 0.98 - 0.15, s * 0.98 + 0.15, 0.33, 0.4, DARK);
  }
  model.box(-4.9, -1.9, -0.19, 0.19, 2.42, 2.78, crane);
  model.box(-6.1, -4.9, -0.13, 0.13, 2.48, 2.72, shade(crane, 0.88));
  model.box(-6.22, -6.06, -0.17, 0.17, 2.3, 2.74, DARK);
  return { model, length: 6.6 };
}

/** The five-tonne class. */
function tonn5(loaded) {
  const model = new Model(loaded);
  const body = paint("#e9edf1", 0.25);
  const bed = paint("#2b6cb0");
  uprightCab(model, { body, half: 1.18, long: 1.14, tall: 2.66 / 2.22, wheel: 1.3, radius: 0.47 });
  underneath(model, { length: 7.9, front: 1.3, rears: [5.75], radius: 0.47, rearRadius: 0.47, half: 1.18, floor: 1.2 });
  flatbed(model, { from: -2.06, to: -7.9, half: 1.18, floor: 1.2, wall: 1.78, body: bed, posts: 2.6, inner: paint("#7f97ad", 0.05) });
  return { model, length: 7.9 };
}

/** A three-axle tipper with a deep steel body that reaches over the cab. */
function samosval(loaded) {
  const model = new Model(loaded);
  const body = paint("#c9372c");
  const half = 1.2;
  uprightCab(model, { body, half, long: 1.22, tall: 2.9 / 2.22, wheel: 1.45, radius: 0.53 });
  underneath(model, { length: 8.03, front: 1.45, rears: [5.05, 6.4], radius: 0.53, rearRadius: 0.53, half, floor: 1.35 });
  flatbed(model, { from: -2.4, to: -8.03, half, floor: 1.35, wall: 2.65, body, posts: 3.1, inner: paint("#8d8f94", 0.05) });
  for (let x = -7.7; x < -2.5; x += 0.86) for (const s of [-1, 1]) model.box(x, x + 0.12, s * (half + 0.03) - 0.04, s * (half + 0.03) + 0.04, 1.3, 2.68, shade(body, 0.8));
  model.box(-2.4, -2.32, -half * 0.94, half * 0.94, 1.35, 3.1, body);
  model.box(-2.4, -1.05, -half * 0.94, half * 0.94, 3.06, 3.14, body);
  return { model, length: 8.03 };
}

/** A tractor with a covered trailer, shortened so that it still reads at the size of a map marker. Loaded, the cover is off. */
function shlanz(loaded) {
  const model = new Model(loaded);
  const body = paint("#e9edf1", 0.25);
  const cover = paint("#1f63b3", 0.12);
  const half = 1.22;
  const length = 12.4;
  uprightCab(model, { body, half: 1.2, long: 1.25, tall: 3.0 / 2.22, wheel: 1.4, radius: 0.5 });
  underneath(model, { length: 5.2, front: 1.4, rears: [4.1], radius: 0.5, rearRadius: 0.5, half: 1.2, floor: 1.2 });
  for (const x of [9.4, 10.6]) for (const s of [-1, 1]) model.wheel(-x, s * 1.0, 0.5, 0.36);
  model.box(-length + 0.1, -3, -0.5, 0.5, 0.95, 1.3, DARK);
  model.box(-length, -2.6, -half, half, 1.28, 1.42, DARK);
  if (loaded) flatbed(model, { from: -2.6, to: -length, half, floor: 1.42, wall: 2.2, body: cover, posts: 3.4, inner: paint("#7f97ad", 0.05) });
  else model.box(-length, -2.6, -half, half, 1.42, 3.6, ([x, y, z], n) =>
    Math.abs(n[2]) > 0.7 ? shade(cover, Math.abs((((x + 0.2) % 1.4) + 1.4) % 1.4) < 0.05 ? 0.85 : 1.12)
      : Math.abs(n[1]) > 0.7 && (Math.abs(((x % 0.7) + 0.7) % 0.7) < 0.035 || z < 1.55) ? shade(cover, 0.72)
        : Math.abs(n[0]) > 0.7 && Math.abs(y) < 0.03 ? shade(cover, 0.6) : cover);
  for (const s of [-1, 1]) model.box(-length - 0.02, -length + 0.03, s * 0.95 - 0.16, s * 0.95 + 0.16, 1.08, 1.24, RED);
  return { model, length };
}

const normalize = (v) => v.map((c) => c / Math.hypot(...v));
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const minus = (a, b) => a.map((c, i) => c - b[i]);
// World directions are east, north, up. The light comes from the upper left of the screen.
const LIGHT = normalize([-0.55, 0.1, 0.95]);

/** Calls plot(index, a, b, c) with the weights of the corners for every pixel inside a triangle. */
function fill(points, width, plot) {
  const [[ax, ay], [bx, by], [cx, cy]] = points;
  const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
  if (Math.abs(area) < 1e-9) return;
  const range = (a, b, c) => [Math.max(0, Math.floor(Math.min(a, b, c))), Math.min(width - 1, Math.ceil(Math.max(a, b, c)))];
  const [x0, x1] = range(ax, bx, cx);
  const [y0, y1] = range(ay, by, cy);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const [px, py] = [x + 0.5, y + 0.5];
      const b = ((px - ax) * (cy - ay) - (cx - ax) * (py - ay)) / area;
      const c = ((bx - ax) * (py - ay) - (px - ax) * (by - ay)) / area;
      const a = 1 - b - c;
      if (a >= 0 && b >= 0 && c >= 0) plot(y * width + x, a, b, c);
    }
  }
}

/** One picture of the truck pointing `heading` radians clockwise from the top of the screen. */
async function draw({ model, length }, heading, { size, span, tilt, ground, slanted }) {
  const width = size * FINE;
  const scale = width / span;
  const eye = [0, -Math.cos(tilt), Math.sin(tilt)];
  const halfway = normalize(LIGHT.map((c, i) => c + eye[i]));
  // Seen at a slant, north-south is shortened. Turn the truck so that it lines up with the street on the flat map.
  const turn = slanted ? heading : Math.atan2(Math.sin(heading), Math.cos(heading) / Math.sin(tilt));
  const [sin, cos] = [Math.sin(turn), Math.cos(turn)];
  const world = ([x, y, z]) => [(x + length / 2) * sin - y * cos, (x + length / 2) * cos + y * sin, z];
  const screen = ([e, n, u]) => [width / 2 + e * scale, width * ground - (n * Math.sin(tilt) + u * Math.cos(tilt)) * scale];

  const color = new Float32Array(width * width * 4);
  const depth = new Float32Array(width * width).fill(-Infinity);
  const shadow = Buffer.alloc(width * width);
  for (const [corners, material] of model.triangles) {
    const w = corners.map(world);
    fill(w.map(([e, n, u]) => screen([e - (LIGHT[0] / LIGHT[2]) * u * 0.6, n - (LIGHT[1] / LIGHT[2]) * u * 0.6, 0])), width, (i) => (shadow[i] = 255));

    let normal = normalize(cross(minus(w[1], w[0]), minus(w[2], w[0])));
    let local = normalize(cross(minus(corners[1], corners[0]), minus(corners[2], corners[0])));
    if (dot(normal, eye) < 0) [normal, local] = [normal, local].map((v) => v.map((c) => -c));
    const light = 0.42 + 0.2 * normal[2] + 0.62 * Math.max(0, dot(normal, LIGHT));
    const glint = Math.max(0, dot(normal, halfway)) ** 24;
    const near = w.map((p) => dot(p, eye));
    fill(w.map(screen), width, (i, a, b, c) => {
      const d = a * near[0] + b * near[1] + c * near[2];
      if (d <= depth[i]) return;
      depth[i] = d;
      const at = [0, 1, 2].map((k) => a * corners[0][k] + b * corners[1][k] + c * corners[2][k]);
      const m = typeof material === "function" ? material(at, local) : material;
      for (let k = 0; k < 3; k++) color[i * 4 + k] = Math.min(1, m.rgb[k] * light + m.shine * glint * 0.7);
      color[i * 4 + 3] = 1;
    });
  }

  const pixels = Buffer.from(color.map((c) => c * 255));
  const truck = await sharp(pixels, { raw: { width, height: width, channels: 4 } }).resize(size, size).png().toBuffer();
  const soft = await sharp(shadow, { raw: { width, height: width, channels: 1 } }).blur((width / span) * 0.08).linear(0.38, 0).raw().toBuffer({ resolveWithObject: true });
  const black = Buffer.alloc(width * width * 4);
  for (let i = 0; i < width * width; i++) black[i * 4 + 3] = soft.data[i * soft.info.channels];
  const below = await sharp(black, { raw: { width, height: width, channels: 4 } }).resize(size, size).png().toBuffer();
  return sharp(below).composite([{ input: truck }]).png().toBuffer();
}

const [target, app] = ["../public/trucks/", "../../driver/assets/trucks/"].map((path) => fileURLToPath(new URL(path, import.meta.url)));
for (const folder of [target, app]) await mkdir(folder, { recursive: true });

/** The truck in all its directions on one sheet. */
async function sheet(truck, view, file) {
  const frames = [];
  for (let i = 0; i < FRAMES; i++) {
    frames.push({ input: await draw(truck, (i / FRAMES) * 2 * Math.PI, { ...view, span: spanOf(truck.length) }), left: (i % COLUMNS) * SIZE, top: Math.floor(i / COLUMNS) * SIZE });
  }
  const { size } = await sharp({ create: { width: COLUMNS * SIZE, height: (FRAMES / COLUMNS) * SIZE, channels: 4, background: "#0000" } })
    .composite(frames)
    .webp({ quality: 82, alphaQuality: 90 })
    .toFile(file);
  console.log(`${basename(file)} ${Math.round(size / 1024)} KB`);
}

for (const [name, build] of Object.entries({ porter, bongo, amjirgaa, mayati, kran, tonn5, samosval, shlanz })) {
  if (process.argv.length > 2 && !process.argv.includes(name)) continue;
  const [truck, full] = [build(false), build(true)];
  for (const [end, view] of [["", MAP_VIEW], ["-3d", TILTED_VIEW]]) {
    await sheet(truck, view, `${target}${name}${end}.webp`);
    await sheet(full, view, `${app}${name}-full${end}.webp`);
  }
  for (const [loaded, file] of [[truck, `${target}${name}-photo.webp`], [full, `${app}${name}-full-photo.webp`]]) {
    await sharp(await draw(loaded, radians(118), { ...PORTRAIT, span: Math.max(truck.length + 0.45, 4.6) })).webp({ quality: 86 }).toFile(file);
  }
  for (const end of ["", "-3d", "-photo"]) await copyFile(`${target}${name}${end}.webp`, `${app}${name}${end}.webp`);
}
