import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { ICON, GROUND, truckParts, type OpenMap } from "./map-view";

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
    close() {
      resize.disconnect();
      map.remove();
    },
  };
};
