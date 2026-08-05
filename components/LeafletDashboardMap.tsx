"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import Link from "next/link";
import { MapContainer, TileLayer, Marker, Popup, Polyline, ZoomControl, useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import {
  Building2,
  Maximize,
  LocateFixed,
  MapPin,
  Flag,
  Timer,
  Hourglass,
  Gauge,
  Users,
  Phone,
  Wifi,
  WifiOff,
  UserSquare2,
  Search,
  Loader2,
  Expand,
  Minimize,
  Crosshair,
} from "lucide-react";
import type { Delivery, Depot, Driver, DeliveryStatus, DriverStatus } from "@/lib/types";
import { deliveryStatusMeta, driverStatusMeta, priorityMeta, vehicleTypeLabel } from "@/lib/status";

type LatLng = [number, number];

interface RouteInfo {
  points: LatLng[];
  distanceKm: number | null;
  durationMin: number | null;
}

// Computed once at module load (not during render) so ETA math stays
// lint-pure; accurate enough for a "22 min ETA" style display.
const CLIENT_LOAD_TIME = Date.now();

const STATUS_STROKE: Record<DeliveryStatus, string> = {
  incoming: "var(--color-status-slate)",
  searching: "var(--color-status-orange)",
  assigned: "var(--color-status-blue)",
  "en-route": "var(--color-status-blue)",
  collected: "var(--color-status-blue)",
  completed: "var(--color-status-green)",
  cancelled: "var(--color-status-red)",
};

function divIcon(html: string, size: number) {
  return L.divIcon({
    html,
    className: "leaflet-custom-icon",
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -size / 2 - 2],
  });
}

function depotIcon() {
  return divIcon(
    renderToStaticMarkup(
      <div className="flex h-8 w-8 items-center justify-center rounded-md border-2 border-accent bg-accent text-on-accent shadow-lg">
        <Building2 size={16} strokeWidth={2.5} />
      </div>
    ),
    32
  );
}

function pickupIcon(status: DeliveryStatus, active: boolean) {
  const meta = deliveryStatusMeta[status];
  const size = active ? 24 : 18;
  return divIcon(
    renderToStaticMarkup(
      <div
        className={`flex items-center justify-center rounded-full border-2 border-app shadow-md ${meta.dot} ${
          active ? "ring-2 ring-accent" : ""
        }`}
        style={{ width: size, height: size }}
      >
        <Flag size={active ? 12 : 9} strokeWidth={2.5} className="text-app" />
      </div>
    ),
    size
  );
}

function destinationIcon(status: DeliveryStatus, active: boolean) {
  const meta = deliveryStatusMeta[status];
  const size = active ? 18 : 12;
  return divIcon(
    renderToStaticMarkup(
      <div
        className={`rounded-full border-2 border-app shadow-md ${meta.dot} ${active ? "ring-2 ring-accent" : ""}`}
        style={{ width: size, height: size }}
      />
    ),
    size
  );
}

// Status colour rings match the fleet's other status badges — see
// lib/status.ts's driverStatusMeta and deliveryStatusMeta for the same
// palette used everywhere else in the dashboard. "on-break" doesn't appear
// in the brief's 5-colour legend (available/busy/searching/offline/
// emergency), so it's folded into the closest semantic match, orange.
const DRIVER_STATUS_RING: Record<DriverStatus, string> = {
  available: "var(--color-status-green)",
  "on-job": "var(--color-status-blue)",
  "on-break": "var(--color-status-orange)",
  offline: "var(--color-status-slate)",
};
const EMERGENCY_RING = "var(--color-status-red)";

// A small top-down car glyph (light body, dark glass) — the vehicle itself
// stays neutral/realistic at every zoom level; status is communicated by
// the coloured ring/glow underneath, not by recolouring the car.
function CarGlyph({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className="drop-shadow-md">
      <rect x="5" y="3" width="14" height="18" rx="6" fill="#f4f4f6" stroke="#18181b" strokeWidth="1" />
      <rect x="7.5" y="5" width="9" height="4.4" rx="1.8" fill="#1f2023" />
      <rect x="7.5" y="14.6" width="9" height="4.2" rx="1.8" fill="#1f2023" />
      <rect x="8.4" y="10.2" width="7.2" height="3.6" rx="1.2" fill="#d4d4d8" />
      <circle cx="7" cy="7.3" r="0.7" fill="#a1a1aa" />
      <circle cx="17" cy="7.3" r="0.7" fill="#a1a1aa" />
    </svg>
  );
}

function carIcon({
  heading,
  ringColor,
  active,
  emergency,
  size = 30,
}: {
  heading: number;
  ringColor: string;
  active: boolean;
  emergency: boolean;
  size?: number;
}) {
  const ring = emergency ? EMERGENCY_RING : ringColor;
  const box = size + 14;
  return divIcon(
    renderToStaticMarkup(
      <div className="relative flex items-center justify-center" style={{ width: box, height: box }}>
        <div
          className={emergency ? "attn-pulse" : undefined}
          style={
            {
              position: "absolute",
              inset: 0,
              borderRadius: "9999px",
              background: `color-mix(in srgb, ${ring} 22%, transparent)`,
              border: `2px solid ${ring}`,
              ["--pulse-color" as string]: `color-mix(in srgb, ${ring} 55%, transparent)`,
            } as React.CSSProperties
          }
        />
        {active && (
          <div className="absolute inset-[-4px] rounded-full ring-2 ring-accent" style={{ opacity: 0.85 }} />
        )}
        <div
          className="relative transition-transform duration-500 ease-linear"
          style={{ transform: `rotate(${heading}deg) scale(${active ? 1.18 : 1})` }}
        >
          <CarGlyph size={size} />
        </div>
      </div>
    ),
    box
  );
}

function toRad(deg: number) {
  return (deg * Math.PI) / 180;
}
function toDeg(rad: number) {
  return (rad * 180) / Math.PI;
}

function bearingBetween(a: LatLng, b: LatLng): number {
  const lat1 = toRad(a[0]);
  const lat2 = toRad(b[0]);
  const dLon = toRad(b[1] - a[1]);
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

function nearestPointIndex(point: LatLng, path: LatLng[]): number {
  let bestIdx = 0;
  let bestDist = Infinity;
  for (let i = 0; i < path.length; i++) {
    const dLat = path[i][0] - point[0];
    const dLng = path[i][1] - point[1];
    const dist = dLat * dLat + dLng * dLng;
    if (dist < bestDist) {
      bestDist = dist;
      bestIdx = i;
    }
  }
  return bestIdx;
}

function headingAlongRoute(point: LatLng, path: LatLng[]): number {
  if (path.length < 2) return 0;
  const idx = nearestPointIndex(point, path);
  const a = path[Math.max(0, idx - 1)];
  const b = path[Math.min(path.length - 1, idx + 1)];
  return bearingBetween(a, b);
}

function progressAlongRoute(point: LatLng, path: LatLng[]): number {
  if (path.length < 2) return 0;
  const idx = nearestPointIndex(point, path);
  return Math.round((idx / (path.length - 1)) * 100);
}

// Deterministic (not Math.random()) so a patrol target doesn't jump to a new
// point on every re-render — stable per driver id across the session.
function seededOffset(seed: string): { dLat: number; dLng: number } {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) & 0xffffffff;
  const angle = (Math.abs(hash) % 360) * (Math.PI / 180);
  const radiusKm = 1.2 + (Math.abs(hash >> 8) % 100) / 100; // ~1.2–2.2km patrol radius
  return {
    dLat: (radiusKm / 111) * Math.cos(angle),
    dLng: (radiusKm / (111 * Math.cos(toRad(0)))) * Math.sin(angle),
  };
}

const PATROL_KEY_PREFIX = "patrol:";
const LIVE_TRACKING_WINDOW_MS = 2 * 60_000;

function isLiveTracked(driver: Driver): boolean {
  if (!driver.locationUpdatedAt) return false;
  return Date.now() - new Date(driver.locationUpdatedAt).getTime() < LIVE_TRACKING_WINDOW_MS;
}

interface AnimState {
  key: string;
  idx: number;
  dir: 1 | -1;
  t: number;
  lastTick: number;
}

// Purely a rendering-layer animation — never writes to Supabase, never
// touches driver.lat/lng in state or the database. It interpolates each
// non-live-tracked driver's marker along the *same real, road-snapped OSRM
// route* already fetched for that booking/patrol loop, so movement follows
// actual streets rather than a straight line. A driver with a recent real
// GPS fix (isLiveTracked) is never touched — their marker always shows their
// real reported position, exactly as before.
function useVehicleAnimation(
  drivers: Driver[],
  deliveries: Delivery[],
  routes: Map<string, RouteInfo>
): Map<string, { pos: LatLng; heading: number }> {
  const animRef = useRef<Map<string, AnimState>>(new Map());
  const [positions, setPositions] = useState<Map<string, { pos: LatLng; heading: number }>>(new Map());

  const routeKeyForDriver = (driver: Driver): string | null => {
    if (driver.status === "on-job") {
      const job = findDriverJob(driver.id, deliveries);
      if (job && job.status !== "completed" && routes.has(job.id)) return job.id;
      return null;
    }
    if (driver.status === "available") {
      const key = `${PATROL_KEY_PREFIX}${driver.id}`;
      return routes.has(key) ? key : null;
    }
    return null; // on-break / offline: stay put
  };

  useEffect(() => {
    let raf: number;
    let lastFlush = 0;
    const POINT_DURATION_MS = 1100;
    const FLUSH_INTERVAL_MS = 150;

    function step(now: number) {
      let changed = false;
      for (const driver of drivers) {
        if (driver.lat === null || driver.lng === null || isLiveTracked(driver)) continue;
        const key = routeKeyForDriver(driver);
        if (!key) {
          if (animRef.current.delete(driver.id)) changed = true;
          continue;
        }
        const route = routes.get(key);
        if (!route || route.points.length < 2) continue;

        let state = animRef.current.get(driver.id);
        if (!state || state.key !== key) {
          const startIdx = nearestPointIndex([driver.lat, driver.lng], route.points);
          state = { key, idx: startIdx, dir: 1, t: 0, lastTick: now };
          animRef.current.set(driver.id, state);
          changed = true;
        }

        const elapsed = now - state.lastTick;
        if (elapsed <= 0) continue;
        state.t += elapsed / POINT_DURATION_MS;
        state.lastTick = now;
        while (state.t >= 1) {
          state.t -= 1;
          let nextIdx = state.idx + state.dir;
          if (nextIdx >= route.points.length) {
            nextIdx = route.points.length - 2;
            state.dir = -1;
          } else if (nextIdx < 0) {
            nextIdx = 1;
            state.dir = 1;
          }
          state.idx = nextIdx;
        }
        changed = true;
      }
      if (changed && now - lastFlush > FLUSH_INTERVAL_MS) {
        lastFlush = now;
        // Derived entirely inside the effect (never read from the ref during
        // render) — this is the one place per tick that turns animRef's
        // idx/dir/t bookkeeping into actual lat/lng positions.
        const next = new Map<string, { pos: LatLng; heading: number }>();
        for (const [driverId, state] of animRef.current) {
          const route = routes.get(state.key);
          if (!route) continue;
          const from = route.points[state.idx];
          const toIdx = Math.min(route.points.length - 1, Math.max(0, state.idx + state.dir));
          const to = route.points[toIdx];
          if (!from || !to) continue;
          const pos: LatLng = [from[0] + (to[0] - from[0]) * state.t, from[1] + (to[1] - from[1]) * state.t];
          next.set(driverId, { pos, heading: bearingBetween(from, to) });
        }
        setPositions(next);
      }
      raf = requestAnimationFrame(step);
    }

    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drivers, deliveries, routes]);

  return positions;
}

const ACTIVE_JOB_PRIORITY: DeliveryStatus[] = ["en-route", "assigned", "collected", "completed"];

function findDriverJob(driverId: string, bookings: Delivery[]): Delivery | undefined {
  const forDriver = bookings.filter((d) => d.driverId === driverId);
  for (const status of ACTIVE_JOB_PRIORITY) {
    const match = forDriver.find((d) => d.status === status);
    if (match) return match;
  }
  return forDriver[0];
}

interface VehiclePopupProps {
  driver: Driver;
  job: Delivery | undefined;
  progress: number | null;
}

function timeAgo(iso: string | null, now: number): string {
  if (!iso) return "No data yet";
  const ms = now - new Date(iso).getTime();
  if (ms < 45_000) return "Just now";
  if (ms < 60 * 60_000) return `${Math.round(ms / 60_000)} min ago`;
  return `${Math.round(ms / 3_600_000)} hr ago`;
}

function EmergencyClearButton({ driverId }: { driverId: string }) {
  const [busy, setBusy] = useState(false);
  async function clear() {
    setBusy(true);
    try {
      await fetch("/api/admin/emergency/clear", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ driverId }),
      });
    } finally {
      setBusy(false);
    }
  }
  return (
    <button
      type="button"
      onClick={clear}
      disabled={busy}
      className="mt-1.5 flex w-full items-center justify-center gap-1.5 rounded-md bg-white/90 px-2 py-1.5 text-[11px] font-semibold text-status-red hover:bg-white disabled:opacity-60"
    >
      Clear SOS alert
    </button>
  );
}

function VehiclePopup({ driver, job, progress }: VehiclePopupProps) {
  const meta = job ? deliveryStatusMeta[job.status] : null;
  const arrivalClock =
    job?.etaMinutes != null
      ? new Date(CLIENT_LOAD_TIME + job.etaMinutes * 60_000).toLocaleTimeString([], {
          hour: "numeric",
          minute: "2-digit",
        })
      : null;
  const headingTo = job?.status === "collected" ? "destination" : "pickup";
  const connected = driver.locationUpdatedAt
    ? CLIENT_LOAD_TIME - new Date(driver.locationUpdatedAt).getTime() < LIVE_TRACKING_WINDOW_MS
    : false;

  return (
    <div className="w-60">
      <div
        className={`mb-2 flex items-center justify-between gap-2 rounded-t-md px-3 py-2 ${driver.emergency ? "bg-status-red" : "bg-black"}`}
        style={{ margin: "-0.75rem -0.85rem 0.5rem" }}
      >
        <span className="truncate text-sm font-semibold text-white">{driver.name}</span>
        {driver.emergency ? (
          <span className="shrink-0 rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-semibold text-white">
            SOS ACTIVE
          </span>
        ) : (
          meta && (
            <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${meta.color} ${meta.bg}`}>
              {meta.label}
            </span>
          )
        )}
      </div>

      {driver.emergency && <EmergencyClearButton driverId={driver.id} />}

      {job ? (
        <div className="space-y-1.5 text-xs">
          <div className="flex items-center gap-1.5 text-text-secondary">
            <MapPin size={11} className="shrink-0 text-text-muted" />
            <span className="truncate">
              Heading to {headingTo}: {job.status === "collected" ? job.destination : job.pickupAddress}
            </span>
          </div>

          {job.status === "completed" ? (
            <div className="flex items-center gap-1.5 text-status-green">
              <Timer size={11} />
              Trip completed
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between text-text-secondary">
                <span className="flex items-center gap-1.5">
                  <Timer size={11} className="text-text-muted" />
                  ETA
                </span>
                <span className="font-medium text-text-primary">
                  {arrivalClock ?? job.scheduledWindow}
                </span>
              </div>
              {job.etaMinutes != null && (
                <div className="flex items-center justify-between text-text-secondary">
                  <span className="flex items-center gap-1.5">
                    <Hourglass size={11} className="text-text-muted" />
                    Remaining
                  </span>
                  <span className="font-medium text-text-primary">{job.etaMinutes} min</span>
                </div>
              )}
            </>
          )}

          <div className="flex items-center gap-1.5 text-text-secondary">
            <LocateFixed size={11} className="shrink-0 text-text-muted" />
            <span className="truncate">{driver.location}</span>
          </div>

          <div className="flex items-center justify-between text-text-muted">
            <span className="font-mono text-text-secondary">{job.reference}</span>
            <span className="truncate">
              {vehicleTypeLabel[driver.vehicleType]} · {driver.vehicleRego}
            </span>
          </div>

          {progress !== null && (
            <div className="pt-0.5">
              <div className="flex items-center justify-between text-[10px] text-text-muted">
                <span className="flex items-center gap-1">
                  <Gauge size={11} />
                  Route progress
                </span>
                <span className="tabular-nums text-text-secondary">{progress}%</span>
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-panel-inset">
                <div className="h-full rounded-full bg-status-blue" style={{ width: `${progress}%` }} />
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-1.5 text-xs">
          <p className="text-text-secondary">
            No active booking — {driverStatusMeta[driver.status].label.toLowerCase()}
          </p>
          <div className="flex items-center gap-1.5 text-text-muted">
            <LocateFixed size={11} className="shrink-0" />
            <span className="truncate">{driver.location}</span>
          </div>
          <p className="text-text-muted">
            {vehicleTypeLabel[driver.vehicleType]} · {driver.vehicleRego}
          </p>
        </div>
      )}

      <div className="mt-2 flex items-center justify-between border-t border-border pt-2 text-[11px] text-text-muted">
        <span className="flex items-center gap-1">
          {connected ? <Wifi size={11} className="text-status-green" /> : <WifiOff size={11} />}
          {connected ? "Connected" : "No live signal"}
        </span>
        <span>{timeAgo(driver.locationUpdatedAt, CLIENT_LOAD_TIME)}</span>
      </div>

      <div className="mt-2 grid grid-cols-2 gap-1.5">
        <a
          href={`tel:${driver.phone}`}
          className="flex items-center justify-center gap-1.5 rounded-md border border-border bg-panel-inset px-2 py-1.5 text-xs font-medium text-text-primary hover:bg-panel-elevated"
        >
          <Phone size={12} className="text-accent" />
          Call
        </a>
        <Link
          href="/fleet-registry"
          className="flex items-center justify-center gap-1.5 rounded-md border border-border bg-panel-inset px-2 py-1.5 text-xs font-medium text-text-primary hover:bg-panel-elevated"
        >
          <UserSquare2 size={12} />
          Profile
        </Link>
      </div>
    </div>
  );
}

async function fetchRoute(from: LatLng, to: LatLng): Promise<RouteInfo | null> {
  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${from[1]},${from[0]};${to[1]},${to[0]}?overview=full&geometries=geojson`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const json = await res.json();
    const route = json?.routes?.[0];
    const coords = route?.geometry?.coordinates as [number, number][] | undefined;
    if (!coords?.length) return null;
    return {
      points: coords.map(([lng, lat]) => [lat, lng] as LatLng),
      distanceKm: typeof route.distance === "number" ? Math.round((route.distance / 1000) * 10) / 10 : null,
      durationMin: typeof route.duration === "number" ? Math.round(route.duration / 60) : null,
    };
  } catch {
    return null;
  }
}

function MapReady({ onReady }: { onReady: (map: L.Map) => void }) {
  const map = useMap();
  useEffect(() => {
    onReady(map);
  }, [map, onReady]);
  return null;
}

// CARTO's free, no-API-key basemaps — Voyager reads as a clean,
// Google-Maps-like light style (white/grey roads, blue-grey highways,
// green parks, blue water, place labels); Dark Matter is a proper dark
// basemap rather than a CSS-inverted light one. Swapped per data-theme via
// a MutationObserver since the toggle (lib/theme.ts) just sets an attribute,
// with no change event to subscribe to.
const TILE_LAYERS = {
  light: {
    url: "https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png",
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>',
  },
  dark: {
    url: "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png",
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>',
  },
} as const;

function useMapTheme(): "light" | "dark" {
  const [theme, setTheme] = useState<"light" | "dark">(() =>
    typeof document !== "undefined" && document.documentElement.getAttribute("data-theme") === "light"
      ? "light"
      : "dark"
  );

  useEffect(() => {
    const root = document.documentElement;
    const observer = new MutationObserver(() => {
      setTheme(root.getAttribute("data-theme") === "light" ? "light" : "dark");
    });
    observer.observe(root, { attributes: true, attributeFilter: ["data-theme"] });
    return () => observer.disconnect();
  }, []);

  return theme;
}

export interface NearestSuggestion {
  bookingId: string;
  driverId: string;
  distanceKm: number;
}

interface LeafletDashboardMapProps {
  depot: Depot;
  drivers: Driver[];
  deliveries: Delivery[];
  selectedDeliveryId: string | null;
  onSelectDelivery: (id: string | null) => void;
  nearestSuggestion?: NearestSuggestion | null;
  highlightedDriverId?: string | null;
}

const ACTIVE_STATUSES: DeliveryStatus[] = ["assigned", "en-route", "collected"];
const SUGGESTION_KEY_PREFIX = "suggestion:";

export default function LeafletDashboardMap({
  depot,
  drivers,
  deliveries,
  selectedDeliveryId,
  onSelectDelivery,
  nearestSuggestion,
  highlightedDriverId,
}: LeafletDashboardMapProps) {
  const [routes, setRoutes] = useState<Map<string, RouteInfo>>(new Map());
  const mapRef = useRef<L.Map | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const initialCenter = useMemo<LatLng>(() => [depot.lat, depot.lng], [depot.lat, depot.lng]);
  const mapTheme = useMapTheme();
  const tileLayer = TILE_LAYERS[mapTheme];
  const [searchQuery, setSearchQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const preFullscreenViewRef = useRef<{ center: L.LatLng; zoom: number } | null>(null);
  const previousBodyOverflowRef = useRef<string | null>(null);

  // Leaflet caches the pixel size of its container at creation time and
  // never re-measures it on its own — the Fullscreen API resizing the DOM
  // element doesn't tell Leaflet anything happened, which is exactly what
  // produced the reported white/grey unrendered bands (tiles were still
  // being drawn at the old, smaller size). invalidateSize() is Leaflet's
  // own "re-measure and redraw" call; it's fired three times because
  // browsers differ in exactly when the fullscreened element's box
  // actually reaches its final size relative to the fullscreenchange event
  // (immediately, next paint, and — as a safety margin for any browser's
  // own fullscreen entry/exit transition — ~300ms later).
  useEffect(() => {
    function resyncMapSize() {
      const map = mapRef.current;
      if (!map) return;
      map.invalidateSize();
      const saved = preFullscreenViewRef.current;
      if (saved) map.setView(saved.center, saved.zoom, { animate: false });
    }

    function onFsChange() {
      const active = document.fullscreenElement === containerRef.current;
      setIsFullscreen(active);

      if (active) {
        previousBodyOverflowRef.current = document.body.style.overflow;
        document.body.style.overflow = "hidden";
      } else {
        document.body.style.overflow = previousBodyOverflowRef.current ?? "";
        previousBodyOverflowRef.current = null;
      }

      resyncMapSize();
      requestAnimationFrame(resyncMapSize);
      window.setTimeout(resyncMapSize, 300);
    }

    function onWindowResize() {
      mapRef.current?.invalidateSize();
    }

    document.addEventListener("fullscreenchange", onFsChange);
    window.addEventListener("resize", onWindowResize);
    return () => {
      document.removeEventListener("fullscreenchange", onFsChange);
      window.removeEventListener("resize", onWindowResize);
      // Belt-and-suspenders: never leave the page unscrollable if this
      // unmounts while still fullscreen (e.g. navigating away).
      if (previousBodyOverflowRef.current !== null) {
        document.body.style.overflow = previousBodyOverflowRef.current;
      }
    };
  }, []);

  const activeBookings = useMemo(
    () => deliveries.filter((d) => d.driverId !== null && ACTIVE_STATUSES.includes(d.status)),
    [deliveries]
  );

  const routeRequests = useMemo(() => {
    const requests: { key: string; from: LatLng; to: LatLng }[] = [];
    for (const booking of activeBookings) {
      const driver = drivers.find((d) => d.id === booking.driverId);
      if (!driver || driver.lat === null || driver.lng === null) continue;
      const destination: LatLng =
        booking.status === "collected" ? [booking.lat, booking.lng] : [booking.pickupLat, booking.pickupLng];
      requests.push({ key: booking.id, from: [driver.lat, driver.lng], to: destination });
    }
    if (nearestSuggestion) {
      const booking = deliveries.find((d) => d.id === nearestSuggestion.bookingId);
      const driver = drivers.find((d) => d.id === nearestSuggestion.driverId);
      if (booking && driver && driver.lat !== null && driver.lng !== null) {
        requests.push({
          key: `${SUGGESTION_KEY_PREFIX}${nearestSuggestion.bookingId}`,
          from: [driver.lat, driver.lng],
          to: [booking.pickupLat, booking.pickupLng],
        });
      }
    }
    // Short patrol loop for available drivers with no live GPS feed — gives
    // the demo fleet a real, road-snapped path to circulate along (see
    // useVehicleAnimation) instead of a straight-line drift.
    for (const driver of drivers) {
      if (driver.status !== "available" || driver.lat === null || driver.lng === null) continue;
      if (isLiveTracked(driver)) continue;
      const { dLat, dLng } = seededOffset(driver.id);
      requests.push({
        key: `${PATROL_KEY_PREFIX}${driver.id}`,
        from: [driver.lat, driver.lng],
        to: [driver.lat + dLat, driver.lng + dLng],
      });
    }
    return requests;
  }, [activeBookings, drivers, nearestSuggestion, deliveries]);

  useEffect(() => {
    let cancelled = false;

    async function loadRoutes() {
      const next = new Map(routes);
      for (const req of routeRequests) {
        if (next.has(req.key)) continue;
        const info = await fetchRoute(req.from, req.to);
        if (cancelled) return;
        next.set(req.key, info ?? { points: [req.from, req.to], distanceKm: null, durationMin: null });
        setRoutes(new Map(next));
      }
    }

    loadRoutes();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeRequests]);

  const simulatedPositions = useVehicleAnimation(drivers, deliveries, routes);

  function handleFitAll() {
    const map = mapRef.current;
    if (!map) return;
    const points: LatLng[] = [
      [depot.lat, depot.lng],
      ...deliveries.flatMap((d): LatLng[] => [
        [d.lat, d.lng],
        [d.pickupLat, d.pickupLng],
      ]),
      ...drivers.filter((d) => d.lat !== null && d.lng !== null).map((d): LatLng => [d.lat as number, d.lng as number]),
    ];
    map.fitBounds(L.latLngBounds(points), { padding: [48, 48] });
  }

  function handleReset() {
    const map = mapRef.current;
    if (!map) return;
    map.flyTo(initialCenter, 12, { duration: 0.6 });
  }

  function handleLocateMe() {
    const map = mapRef.current;
    if (!map || !navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => map.flyTo([pos.coords.latitude, pos.coords.longitude], 15, { duration: 0.6 }),
      () => setSearchError("Couldn't get your location.")
    );
  }

  function handleToggleFullscreen() {
    const el = containerRef.current;
    const map = mapRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      document.exitFullscreen();
    } else {
      if (map) preFullscreenViewRef.current = { center: map.getCenter(), zoom: map.getZoom() };
      el.requestFullscreen().catch(() => setSearchError("Fullscreen isn't available in this browser."));
    }
  }

  async function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    const query = searchQuery.trim();
    if (!query) return;
    setSearching(true);
    setSearchError(null);
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(`${query}, Tasmania, Australia`)}`
      );
      const results = (await res.json()) as { lat: string; lon: string; display_name: string }[];
      const match = results[0];
      if (!match) {
        setSearchError("No matching location found.");
        return;
      }
      mapRef.current?.flyTo([Number(match.lat), Number(match.lon)], 15, { duration: 0.6 });
    } catch {
      setSearchError("Search failed — check your connection.");
    } finally {
      setSearching(false);
    }
  }

  const selectedBooking = selectedDeliveryId ? deliveries.find((d) => d.id === selectedDeliveryId) : null;
  const activeSuggestionInfo =
    nearestSuggestion && nearestSuggestion.bookingId === selectedDeliveryId
      ? routes.get(`${SUGGESTION_KEY_PREFIX}${nearestSuggestion.bookingId}`)
      : null;
  const selectedRouteInfo = selectedBooking ? routes.get(selectedBooking.id) : null;

  return (
    <div ref={containerRef} className="leaflet-map-fullscreen-host relative h-full w-full bg-panel-inset">
      <form
        onSubmit={handleSearchSubmit}
        className="absolute left-1/2 top-3 z-[1000] w-[min(280px,calc(100%-6rem))] -translate-x-1/2"
      >
        <div className="relative">
          <Search size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-text-muted" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search an address or suburb…"
            className="w-full rounded-md border border-border bg-panel/95 py-1.5 pl-7 pr-7 text-xs text-text-primary shadow-sm backdrop-blur-sm placeholder:text-text-muted focus:border-border-strong focus:outline-none focus:ring-1 focus:ring-accent/40"
          />
          {searching && <Loader2 size={13} className="absolute right-2.5 top-1/2 -translate-y-1/2 animate-spin text-text-muted" />}
        </div>
        {searchError && (
          <p className="mt-1 rounded-md bg-panel/95 px-2 py-1 text-[11px] text-status-red shadow-sm">{searchError}</p>
        )}
      </form>

      <MapContainer center={initialCenter} zoom={12} scrollWheelZoom zoomControl={false} className="h-full w-full" ref={mapRef}>
        <ZoomControl position="topright" />
        <MapReady onReady={(map) => (mapRef.current = map)} />
        <TileLayer key={mapTheme} attribution={tileLayer.attribution} url={tileLayer.url} />

        {activeBookings.map((booking) => {
          const route = routes.get(booking.id);
          if (!route) return null;
          const isSelected = booking.id === selectedDeliveryId;
          const dimmed = selectedDeliveryId !== null && !isSelected;
          return (
            <Polyline
              key={booking.id}
              positions={route.points}
              pathOptions={{
                color: STATUS_STROKE[booking.status],
                weight: isSelected ? 5 : 3,
                opacity: dimmed ? 0.2 : isSelected ? 0.95 : 0.55,
              }}
              eventHandlers={{ click: () => onSelectDelivery(booking.id) }}
            />
          );
        })}

        {nearestSuggestion &&
          (() => {
            const route = routes.get(`${SUGGESTION_KEY_PREFIX}${nearestSuggestion.bookingId}`);
            if (!route) return null;
            return (
              <Polyline
                positions={route.points}
                pathOptions={{
                  color: "var(--color-accent)",
                  weight: 4,
                  opacity: 0.9,
                  dashArray: "6 6",
                }}
              />
            );
          })()}

        <Marker position={[depot.lat, depot.lng]} icon={depotIcon()}>
          <Popup>
            <p className="text-xs font-semibold uppercase tracking-wide text-accent">Base</p>
            <p className="mt-0.5 text-sm font-medium text-text-primary">{depot.name}</p>
            <p className="mt-0.5 text-xs text-text-secondary">{depot.address}</p>
          </Popup>
        </Marker>

        {deliveries
          .filter((d) => d.status !== "completed" && d.status !== "cancelled")
          .map((booking) => (
            <Marker
              key={`pickup-${booking.id}`}
              position={[booking.pickupLat, booking.pickupLng]}
              icon={pickupIcon(booking.status, booking.id === selectedDeliveryId)}
              eventHandlers={{
                click: () => onSelectDelivery(booking.id === selectedDeliveryId ? null : booking.id),
              }}
            >
              <Popup>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-medium text-text-secondary">{booking.reference}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${deliveryStatusMeta[booking.status].color} ${deliveryStatusMeta[booking.status].bg}`}
                  >
                    {deliveryStatusMeta[booking.status].label}
                  </span>
                </div>
                <p className="mt-1 text-sm font-medium text-text-primary">{booking.customer}</p>
                <p className="mt-0.5 flex items-center gap-1 text-xs text-text-secondary">
                  <Flag size={11} className="shrink-0 text-status-green" />
                  Pickup: {booking.pickupAddress}, {booking.pickupSuburb}
                </p>
                <p className="mt-0.5 flex items-center gap-1 text-xs text-text-secondary">
                  <MapPin size={11} className="shrink-0 text-status-red" />
                  Drop-off: {booking.destination}, {booking.suburb}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-text-muted">
                  <span className={priorityMeta[booking.priority].color}>{priorityMeta[booking.priority].label}</span>
                  <span className="flex items-center gap-1">
                    <Timer size={11} />
                    {booking.etaMinutes !== null ? `${booking.etaMinutes} min ETA` : booking.scheduledWindow}
                  </span>
                  <span className="flex items-center gap-1">
                    <Users size={11} />
                    {booking.passengerCount}
                  </span>
                </div>
              </Popup>
            </Marker>
          ))}

        {deliveries
          .filter((d) => d.status !== "completed" && d.status !== "cancelled")
          .map((booking) => (
            <Marker
              key={`dest-${booking.id}`}
              position={[booking.lat, booking.lng]}
              icon={destinationIcon(booking.status, booking.id === selectedDeliveryId)}
              eventHandlers={{
                click: () => onSelectDelivery(booking.id === selectedDeliveryId ? null : booking.id),
              }}
            />
          ))}

        {drivers
          .filter((d) => d.lat !== null && d.lng !== null)
          .map((driver) => {
            const job = findDriverJob(driver.id, deliveries);
            const isSuggested = nearestSuggestion?.driverId === driver.id;
            const highlighted =
              (job !== undefined && job.id === selectedDeliveryId) || isSuggested || driver.id === highlightedDriverId;
            const driverPos: LatLng = [driver.lat as number, driver.lng as number];
            const isCarrying = driver.status === "on-job" && job !== undefined && job.status !== "completed";
            const sim = simulatedPositions.get(driver.id);

            let heading = 0;
            let progress: number | null = null;

            if (isCarrying && job) {
              const route = routes.get(job.id);
              if (route && route.points.length > 1) {
                heading = headingAlongRoute(driverPos, route.points);
                progress = progressAlongRoute(driverPos, route.points);
              } else {
                heading = bearingBetween(driverPos, [job.pickupLat, job.pickupLng]);
              }
            }

            const renderPos = sim?.pos ?? driverPos;
            if (sim) heading = sim.heading;

            const icon = carIcon({
              heading,
              ringColor: DRIVER_STATUS_RING[driver.status],
              active: highlighted,
              emergency: driver.emergency,
            });

            return (
              <Marker key={driver.id} position={renderPos} icon={icon}>
                <Popup>
                  <VehiclePopup driver={driver} job={job} progress={progress} />
                </Popup>
              </Marker>
            );
          })}
      </MapContainer>

      {(activeSuggestionInfo || selectedRouteInfo) && (
        <div className="absolute left-3 top-3 z-[1000] rounded-md border border-border bg-panel/95 px-3 py-2 text-xs shadow-md backdrop-blur-sm">
          {activeSuggestionInfo ? (
            <>
              <p className="font-semibold text-accent">Suggested taxi route</p>
              <p className="mt-0.5 text-text-secondary">
                {activeSuggestionInfo.distanceKm ?? nearestSuggestion?.distanceKm} km
                {activeSuggestionInfo.durationMin !== null && ` · ${activeSuggestionInfo.durationMin} min to pickup`}
              </p>
            </>
          ) : (
            selectedRouteInfo && (
              <>
                <p className="font-semibold text-text-primary">Route to {selectedBooking?.status === "collected" ? "destination" : "pickup"}</p>
                <p className="mt-0.5 text-text-secondary">
                  {selectedRouteInfo.distanceKm !== null ? `${selectedRouteInfo.distanceKm} km` : "—"}
                  {selectedRouteInfo.durationMin !== null && ` · ${selectedRouteInfo.durationMin} min`}
                </p>
              </>
            )
          )}
        </div>
      )}

      <div className="absolute bottom-3 left-3 z-[1000] flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-border bg-panel/90 px-2.5 py-1.5 text-[10px] text-text-secondary backdrop-blur-sm">
        <span className="flex items-center gap-1">
          <span className="h-1.5 w-1.5 rounded-full bg-status-orange" /> Searching
        </span>
        <span className="flex items-center gap-1">
          <span className="h-1.5 w-1.5 rounded-full bg-status-blue" /> En Route
        </span>
        <span className="flex items-center gap-1">
          <span className="h-1.5 w-1.5 rounded-full bg-status-green" /> Completed
        </span>
        <span className="flex items-center gap-1">
          <span className="h-1.5 w-1.5 rounded-full bg-status-red" /> Cancelled
        </span>
      </div>

      <div className="absolute bottom-3 right-3 z-[1000] flex flex-col gap-1.5">
        <button
          type="button"
          onClick={handleFitAll}
          title="Fit all markers"
          className="flex h-11 w-11 items-center justify-center rounded-md border border-border bg-panel text-text-secondary shadow-sm hover:text-text-primary"
        >
          <Maximize size={15} />
        </button>
        <button
          type="button"
          onClick={handleReset}
          title="Reset view"
          className="flex h-11 w-11 items-center justify-center rounded-md border border-border bg-panel text-text-secondary shadow-sm hover:text-text-primary"
        >
          <LocateFixed size={15} />
        </button>
        <button
          type="button"
          onClick={handleLocateMe}
          title="My location"
          className="flex h-11 w-11 items-center justify-center rounded-md border border-border bg-panel text-text-secondary shadow-sm hover:text-text-primary"
        >
          <Crosshair size={15} />
        </button>
        <button
          type="button"
          onClick={handleToggleFullscreen}
          title={isFullscreen ? "Exit fullscreen" : "Fullscreen"}
          className="flex h-11 w-11 items-center justify-center rounded-md border border-border bg-panel text-text-secondary shadow-sm hover:text-text-primary"
        >
          {isFullscreen ? <Minimize size={15} /> : <Expand size={15} />}
        </button>
      </div>
    </div>
  );
}
