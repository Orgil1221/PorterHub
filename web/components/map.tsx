"use client";

import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useEffect, useRef } from "react";
import type { MyTruck, Truck } from "@/lib/types";

export type Point = { lat: number; lng: number };

const TILES = process.env.NEXT_PUBLIC_TILE_URL || "https://tile.openstreetmap.org/{z}/{x}/{y}.png";

const truckIcon = (selected: boolean) =>
  L.divIcon({
    className: selected ? "truck-marker selected" : "truck-marker",
    html: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 7h11v9H2zM14 10h4l4 4v2h-8z"/><circle cx="7" cy="17" r="2"/><circle cx="18" cy="17" r="2"/></svg>',
    iconSize: [40, 40],
    iconAnchor: [20, 20],
  });

/** The pickup point is whatever sits under the fixed pin in the middle of the map. */
export default function Map({
  start,
  moveTo,
  trucks,
  mine,
  selected,
  onMove,
  onSelect,
}: {
  start: Point;
  moveTo: Point | null;
  trucks: Truck[];
  mine: MyTruck | null;
  selected: string | null;
  onMove: (p: Point) => void;
  onSelect: (id: string) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const handlers = useRef({ onMove, onSelect });
  useEffect(() => {
    handlers.current = { onMove, onSelect };
  });

  useEffect(() => {
    const m = L.map(box.current!, { zoomControl: false }).setView(start, 14);
    m.attributionControl.setPrefix(false).setPosition("topright");
    L.tileLayer(TILES, {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(m);
    layer.current = L.layerGroup().addTo(m);
    m.on("moveend", () => {
      const { lat, lng } = m.getCenter();
      handlers.current.onMove({ lat, lng });
    });
    const resize = new ResizeObserver(() => m.invalidateSize());
    resize.observe(box.current!);
    map.current = m;
    return () => {
      resize.disconnect();
      m.remove();
    };
    // The map is created once; later moves go through `moveTo`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (moveTo) map.current?.setView(moveTo, 15);
  }, [moveTo]);

  useEffect(() => {
    layer.current?.clearLayers();
    for (const t of trucks) {
      L.marker(t, { icon: truckIcon(t.id === selected), title: t.name, zIndexOffset: t.id === selected ? 1000 : 0 })
        .on("click", () => handlers.current.onSelect(t.id))
        .addTo(layer.current!);
    }
    if (mine) L.marker(mine, { icon: truckIcon(true), title: mine.name, zIndexOffset: 2000, interactive: false }).addTo(layer.current!);
  }, [trucks, mine, selected]);

  return <div ref={box} className="map" />;
}
