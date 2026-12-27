import { truckModel } from "@/lib/types";

export type Point = { lat: number; lng: number };

/** What the page needs from a map, whoever draws it. Zoom levels are Leaflet's. */
export type MapView = {
  moveTo(place: Point, zoom: number): void;
  /** Between the flat view from above and the tilted one with 3D buildings; absent where the map has only the flat one. */
  tilt?(on: boolean): void;
  /** How the trucks must be drawn right now. */
  look(): Look;
  /** True while the trucks must be left where they are. */
  busy(): boolean;
  addTruck(place: Point, type: string, name: string, onClick: () => void): TruckMarker;
  /** Draws a trip in place of the one before; null takes it off. */
  showTrip(trip: Trip | null): void;
  /** Moves the map so that all of the trip is in view. */
  fit(trip: Trip): void;
  close(): void;
};

/** From the pickup to the destination. `path` is the way by road; without it only the two ends are drawn, never a straight line. */
export type Trip = { from: Point; to: Point; path?: Point[] | null };

/** South-west and north-east corners around a trip. */
export function tripBox({ from, to, path }: Trip): [Point, Point] {
  const all = [from, to, ...(path ?? [])];
  const [lats, lngs] = [all.map((p) => p.lat), all.map((p) => p.lng)];
  return [
    { lat: Math.min(...lats), lng: Math.min(...lngs) },
    { lat: Math.max(...lats), lng: Math.max(...lngs) },
  ];
}
export const LINE = { color: "#1d4fc4", edge: "#ffffff", width: 5, edgeWidth: 9 };
/** Clear of the logo above, the buttons at the right and the sheet below. */
export const FIT = { top: 112, right: 72, bottom: 52, left: 40 };
export const FIT_ZOOM = 16; // Leaflet's

export type Look = {
  /** Degrees clockwise from north that point up. */
  up: number;
  /** How large something at this place appears, 1 in the middle of the map: on a tilted map far things are smaller. */
  sizeAt(place: Point): number;
};

export type TruckMarker = {
  /** Holds the picture; gets the class `selected`. */
  element: HTMLElement;
  move(place: Point): void;
  resize?(size: number): void;
  raise(up: boolean): void;
  remove(): void;
};

const DEGREE_M = 111_320;
/** Metres east and north from one point to another; exact enough within a city. */
export const offset = (from: Point, to: Point) => ({
  east: (to.lng - from.lng) * DEGREE_M * Math.cos((from.lat * Math.PI) / 180),
  north: (to.lat - from.lat) * DEGREE_M,
});

export type OpenMap = (
  box: HTMLElement,
  options: {
    place: Point;
    zoom: number;
    onMove: (place: Point, zoom: number) => void;
    /** After the visitor or the page tilted the map or laid it flat. */
    onTilt: (tilted: boolean) => void;
    onFail: () => void;
  },
) => MapView;

export const ICON = 76;
/** How far down the picture the truck touches the ground. */
export const GROUND = 0.56;

export const truckParts = (type: string) =>
  `<span class="spot"></span><span class="truck3d" style="--flat:url(/trucks/${truckModel(type)}.webp);--tilted:url(/trucks/${truckModel(type)}-3d.webp)"></span>`;
