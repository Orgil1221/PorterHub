import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { FIT, FIT_ZOOM, ICON, GROUND, LINE, tripBox, truckParts, type OpenMap } from "./map-view";

const TILES = process.env.NEXT_PUBLIC_TILE_URL || "https://tile.openstreetmap.org/{z}/{x}/{y}.png";

/** OpenStreetMap, drawn by Leaflet: used without a HiHi key, and whenever HiHi's map cannot load. */
export const openMap: OpenMap = (box, { place, zoom, onMove }) => {
  const map = L.map(box, { zoomControl: false }).setView(place, zoom);
  map.attributionControl.setPrefix(false).setPosition("bottomleft");
  L.tileLayer(TILES, {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  }).addTo(map);
  map.on("moveend", () => {
    const { lat, lng } = map.getCenter();
    onMove({ lat, lng }, map.getZoom());
  });
  const trip = L.layerGroup().addTo(map);
  let zooming = false;
  map.on("zoomstart", () => (zooming = true)).on("zoomend", () => (zooming = false));
  const resize = new ResizeObserver(() => map.invalidateSize());
  resize.observe(box);

  return {
    moveTo: (p, z) => void map.setView(p, z),
    look: () => ({ up: 0, sizeAt: () => 1 }),
    busy: () => zooming, // Leaflet moves the markers itself then
    addTruck(p, type, name, onClick) {
      const icon = L.divIcon({
        className: "truck-marker",
        html: truckParts(type),
        iconSize: [ICON, ICON],
        iconAnchor: [ICON / 2, ICON * GROUND],
      });
      const marker = L.marker(p, { icon, title: name, alt: name }).on("click", onClick).addTo(map);
      return {
        element: marker.getElement()!,
        move: (to) => void marker.setLatLng(to),
        raise: (up) => void marker.setZIndexOffset(up ? 2000 : 0),
        remove: () => void marker.remove(),
      };
    },
    showTrip(next) {
      trip.clearLayers();
      if (!next) return;
      if (next.path) {
        L.polyline(next.path, { color: LINE.edge, weight: LINE.edgeWidth, interactive: false }).addTo(trip);
        L.polyline(next.path, { color: LINE.color, weight: LINE.width, interactive: false }).addTo(trip);
      }
      for (const end of ["from", "to"] as const) {
        const icon = L.divIcon({ className: `trip-end ${end}`, iconSize: [22, 22] });
        L.marker(next[end], { icon, interactive: false, keyboard: false }).addTo(trip);
      }
    },
    fit(next) {
      map.fitBounds(L.latLngBounds(tripBox(next).map((p) => L.latLng(p))), {
        paddingTopLeft: [FIT.left, FIT.top],
        paddingBottomRight: [FIT.right, FIT.bottom],
        maxZoom: FIT_ZOOM,
        animate: false,
      });
    },
    close() {
      resize.disconnect();
      map.remove();
    },
  };
};
