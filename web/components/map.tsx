"use client";

import { useEffect, useRef, useState } from "react";
import type { MyTruck, Truck } from "@/lib/types";
import { offset, type Look, type MapView, type Point, type Trip, type TruckMarker } from "./map-view";

export type { Point };

// The 3D trucks are ready-made pictures of one model turned in steps; tools/trucks.mjs draws them.
const FRAMES = 48;
const COLUMNS = 8;

const JITTER_M = 8; // a parked phone's position wanders this much
const JUMP_M = 3000; // farther than this it is not driving, the position was simply old
const TURN_MS = 700;
const FRAME_MS = 40;

/** A truck on the map that drives from each reported position to the next instead of jumping. */
class MovingTruck {
  private at: Point;
  private from: Point;
  private to: Point;
  private started = performance.now();
  private lasts = 0;
  private heading = 120; // degrees clockwise from north; unknown until the truck moves
  private turnFrom = 120;
  private turnBy = 0;
  private shown = -1;
  private size = 1;

  constructor(
    readonly marker: TruckMarker,
    { lat, lng }: Point,
  ) {
    this.at = this.from = this.to = { lat, lng };
  }

  /** `animate` is false when the visitor asked for less motion. */
  report({ lat, lng }: Point, now: number, animate: boolean) {
    if (lat === this.to.lat && lng === this.to.lng) return;
    const { east, north } = offset(this.at, { lat, lng });
    const metres = Math.hypot(east, north);
    // Arrive about when the following report is due, so the truck keeps rolling.
    this.lasts = !animate || metres > JUMP_M ? 0 : Math.min(32_000, Math.max(6_000, now - this.started));
    this.from = this.at;
    this.to = { lat, lng };
    this.started = now;
    this.turnFrom = this.heading;
    const heading = (Math.atan2(east, north) * 180) / Math.PI;
    this.turnBy = metres > JITTER_M ? ((heading - this.heading + 540) % 360) - 180 : 0; // the shorter way round
  }

  draw(now: number, { up, sizeAt }: Look) {
    const passed = now - this.started;
    if (this.at !== this.to) {
      const t = this.lasts ? Math.min(1, passed / this.lasts) : 1;
      const { from, to } = this;
      this.at = t === 1 ? to : { lat: from.lat + (to.lat - from.lat) * t, lng: from.lng + (to.lng - from.lng) * t };
      this.marker.move(this.at);
    }
    const size = Math.round(sizeAt(this.at) * 100) / 100;
    if (size !== this.size) this.marker.resize?.((this.size = size));
    const turned = this.lasts ? Math.min(1, passed / TURN_MS) : 1;
    this.heading = (this.turnFrom + this.turnBy * turned + 360) % 360;
    const frame = Math.round((((this.heading - up + 720) % 360) / 360) * FRAMES) % FRAMES;
    const picture = this.marker.element.querySelector<HTMLElement>(".truck3d");
    if (picture && frame !== this.shown) {
      const [column, row] = [frame % COLUMNS, Math.floor(frame / COLUMNS)];
      picture.style.backgroundPosition = `${(column / (COLUMNS - 1)) * 100}% ${(row / (FRAMES / COLUMNS - 1)) * 100}%`;
      this.shown = frame;
    }
  }
}

/** The pickup point is whatever sits under the fixed pin in the middle of the map, until there is a trip to show. */
export default function Map({
  start,
  moveTo,
  trucks,
  mine,
  trip,
  selected,
  onMove,
  onSelect,
}: {
  start: Point;
  moveTo: Point | null;
  trucks: Truck[];
  mine: MyTruck | null;
  trip: Trip | null;
  selected: string | null;
  onMove: (p: Point) => void;
  onSelect: (id: string) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [provider, setProvider] = useState<"hihi" | "osm">(process.env.NEXT_PUBLIC_HIHI_KEY ? "hihi" : "osm");
  const live = useRef<MapView | null>(null);
  const [opened, setOpened] = useState(0); // counts maps, so that each new one gets its trucks
  const [canTilt, setCanTilt] = useState(false);
  const [tilted, setTilted] = useState(false);
  const looking = useRef({ place: start, zoom: 14 }); // survives a change of provider
  const fleet = useRef(new globalThis.Map<string, MovingTruck>());
  const handlers = useRef({ onMove, onSelect });
  useEffect(() => {
    handlers.current = { onMove, onSelect };
  });

  // Only the map in use is downloaded.
  useEffect(() => {
    const trucksOnMap = fleet.current;
    let gone = false;
    let request = 0;
    const load = provider === "hihi" ? import("./map-hihi") : import("./map-osm");
    load
      .then(({ openMap }) => {
        if (gone) return;
        const map = openMap(box.current!, {
          ...looking.current,
          onMove(place, zoom) {
            looking.current = { place, zoom };
            handlers.current.onMove(place);
          },
          onTilt: setTilted,
          onFail: () => setProvider("osm"),
        });
        live.current = map;
        setOpened((n) => n + 1);
        setCanTilt(Boolean(map.tilt));
        setTilted(false);
        // One loop moves every truck.
        let last = 0;
        request = requestAnimationFrame(function step(now) {
          request = requestAnimationFrame(step);
          if (map.busy() || now - last < FRAME_MS) return;
          last = now;
          const look = map.look();
          for (const truck of trucksOnMap.values()) truck.draw(now, look);
        });
      })
      .catch((error) => {
        console.error(error);
        if (!gone) setProvider("osm");
      });
    return () => {
      gone = true;
      cancelAnimationFrame(request);
      trucksOnMap.clear();
      live.current?.close();
      live.current = null;
    };
  }, [provider]);

  useEffect(() => {
    if (!moveTo) return;
    looking.current = { place: moveTo, zoom: 15 };
    live.current?.moveTo(moveTo, 15);
  }, [moveTo]);

  // After the effect above, so that a trip wins over a single place.
  useEffect(() => {
    const view = live.current;
    if (!view) return;
    view.showTrip(trip);
    if (!trip) return;
    view.fit(trip);
    // The sheet changes the size of the map; keep the trip in view until the visitor moves the map themselves.
    const element = box.current!;
    const resize = new ResizeObserver(() => view.fit(trip));
    const leave = () => resize.disconnect();
    resize.observe(element);
    element.addEventListener("pointerdown", leave);
    element.addEventListener("wheel", leave, { passive: true });
    return () => {
      leave();
      element.removeEventListener("pointerdown", leave);
      element.removeEventListener("wheel", leave);
    };
  }, [opened, trip]);

  useEffect(() => {
    const view = live.current;
    if (!view) return;
    const now = performance.now();
    const animate = !matchMedia("(prefers-reduced-motion: reduce)").matches;
    const shown = mine ? [...trucks.filter((t) => t.id !== mine.id), mine] : trucks;
    for (const t of shown) {
      let truck = fleet.current.get(t.id);
      if (!truck) {
        truck = new MovingTruck(view.addTruck(t, t.vehicle_type, t.name, () => handlers.current.onSelect(t.id)), t);
        fleet.current.set(t.id, truck);
      }
      truck.report(t, now, animate);
      const marked = t.id === selected || t.id === mine?.id;
      truck.marker.element.classList.toggle("selected", marked);
      truck.marker.raise(marked);
    }
    for (const [id, truck] of fleet.current) {
      if (shown.some((t) => t.id === id)) continue;
      truck.marker.remove();
      fleet.current.delete(id);
    }
  }, [opened, trucks, mine, selected]);

  // A fresh element for each provider, so neither finds the other's leftovers.
  return (
    <>
      <div key={provider} ref={box} className={`map ${provider}`} />
      {canTilt && (
        <button className="tilt" role="switch" aria-checked={tilted} aria-label="3D харагдац" onClick={() => live.current?.tilt?.(!tilted)}>
          <span>2D</span>
          <span>3D</span>
        </button>
      )}
    </>
  );
}
