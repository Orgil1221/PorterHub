import { Map, Marker, Polyline } from "@hihimn/maps";
import { truckModel, truckPicture } from "@/lib/types";
import { setUpHihi } from "./hihi";
import { FIT, FIT_ZOOM, ICON, GROUND, LINE, offset, tripBox, truckParts, type OpenMap } from "./map-view";

// The same place looks equally large one zoom step lower than on Leaflet, whose tiles are half the size.
const ZOOM_STEP = 1;
const PITCH = 55;
const BUILDINGS_ZOOM = 15.7; // the 3D buildings fade in between 15 and 16
const TILT_MS = 700;
const SLANTED = 28; // from this tilt on, the trucks are shown in their lower, slanted view
const CAMERA = 1.5; // the camera is this many map heights away from the middle of the map
const radians = (degrees: number) => (degrees * Math.PI) / 180;
// After the first view a single failed tile is harmless; these mean that no more tiles will come.
const REFUSED = ["invalid_api_key", "api_key_revoked", "api_key_restricted", "scope_not_allowed", "quota_exceeded", "forbidden"];

/** HiHi's map of Mongolia. `onFail` is called at most once, when the page should show another map instead. */
export const openMap: OpenMap = (box, { place, zoom, onMove, onTilt, onFail }) => {
  setUpHihi();
  let closed = false;
  const fail = (error: { code?: string; message?: string }) => {
    if (closed) return;
    closed = true;
    console.warn(`HiHi map: ${error.code ?? "error"}: ${error.message ?? ""}`);
    onFail();
  };
  const map = new Map(box, { center: place, zoom: zoom - ZOOM_STEP, theme: "light", language: "mn" });
  map.whenLoaded().catch(fail);
  map.on("error", ({ error }) => {
    if (REFUSED.includes(error.code)) fail(error);
  });
  map.on("moveend", ({ center: [lng, lat], zoom: z, pitch }) => {
    if (closed) return;
    onMove({ lat, lng }, z + ZOOM_STEP);
    onTilt(pitch > 1);
  });
  // The slanted pictures are fetched when the map first tilts, and shown once they are here, so no truck blinks.
  const types = new Set<string>();
  const fetched = new globalThis.Map<string, HTMLImageElement>();
  const slant = () => {
    const pitch = map.getPitch();
    if (pitch > 1) {
      for (const type of types) {
        if (fetched.has(type)) continue;
        const picture = new Image();
        fetched.set(type, picture);
        picture.onload = picture.onerror = slant;
        picture.src = truckPicture(type, "-3d");
      }
    }
    if (!closed) box.classList.toggle("slanted", pitch > SLANTED && [...fetched.values()].every((p) => p.complete));
  };
  map.on("move", slant);
  let trip: { remove(): unknown }[] = [];
  let flatZoom: number | null = null; // where tilt() zoomed in from

  return {
    moveTo: (p, z) => void map.flyTo({ center: p, zoom: map.getPitch() > 1 ? map.getZoom() : z - ZOOM_STEP, duration: 0 }),
    tilt(on) {
      const duration = matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : TILT_MS;
      const now = map.getZoom();
      if (on) {
        const near = trip.length ? now : Math.max(now, BUILDINGS_ZOOM); // a trip stays in view
        flatZoom = now < near ? now : null;
        map.flyTo({ pitch: PITCH, zoom: near, duration });
      } else {
        // Back to the earlier zoom, unless the visitor has chosen another one since.
        const back = flatZoom !== null && Math.abs(now - BUILDINGS_ZOOM) < 0.05 ? flatZoom : now;
        map.flyTo({ pitch: 0, bearing: 0, zoom: back, duration });
      }
    },
    look() {
      const [lng, lat] = map.getCenter();
      const up = map.getBearing();
      const pitch = radians(map.getPitch());
      if (pitch < 0.02) return { up, sizeAt: () => 1 };
      const metresPerPixel = (78_271.5 * Math.cos(radians(lat))) / 2 ** map.getZoom();
      const camera = box.clientHeight * CAMERA;
      return {
        up,
        sizeAt(p) {
          const { east, north } = offset({ lat, lng }, p);
          const ahead = (north * Math.cos(radians(up)) + east * Math.sin(radians(up))) / metresPerPixel;
          const distance = camera + ahead * Math.sin(pitch);
          return distance > 0 ? Math.min(1.5, Math.max(0.6, camera / distance)) : 1;
        },
      };
    },
    busy: () => false,
    addTruck(p, type, name, onClick) {
      // The map positions the outer element, so the shift that puts the wheels on the spot goes on the inner one.
      const outer = document.createElement("div");
      outer.style.cssText = `width:${ICON}px;height:${ICON}px;pointer-events:none`;
      const element = document.createElement("div");
      element.className = "truck-marker";
      element.style.cssText = `position:absolute;inset:0;top:${(0.5 - GROUND) * ICON}px;height:${ICON}px;transform-origin:50% ${GROUND * 100}%`;
      element.innerHTML = truckParts(type);
      outer.append(element);
      types.add(truckModel(type));
      slant();
      const marker = new Marker({ position: p, element: outer, anchor: "center", title: name }).on("click", onClick).addTo(map);
      return {
        element,
        move: (to) => void marker.setPosition(to),
        resize: (size) => void (element.style.transform = `scale(${size})`),
        raise: (up) => void (outer.style.zIndex = up ? "1" : ""),
        remove: () => void marker.remove(),
      };
    },
    showTrip(next) {
      for (const part of trip) part.remove();
      trip = [];
      if (!next) return;
      if (next.path) {
        trip.push(new Polyline({ path: next.path, color: LINE.edge, width: LINE.edgeWidth }).addTo(map));
        trip.push(new Polyline({ path: next.path, color: LINE.color, width: LINE.width }).addTo(map));
      }
      for (const end of ["from", "to"] as const) {
        const element = document.createElement("div");
        element.className = `trip-end ${end}`;
        trip.push(new Marker({ position: next[end], element, anchor: "center" }).addTo(map));
      }
    },
    fit(next) {
      const [sw, ne] = tripBox(next);
      map.fitBounds([sw.lng, sw.lat, ne.lng, ne.lat], { padding: FIT, maxZoom: FIT_ZOOM - ZOOM_STEP, duration: 0 });
    },
    close() {
      closed = true;
      map.destroy();
    },
  };
};
