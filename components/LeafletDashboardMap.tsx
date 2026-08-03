"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MapContainer, TileLayer, Marker, Popup, Polyline, ZoomControl, useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import {
  Building2,
  Car,
  Maximize,
  LocateFixed,
  MapPin,
  Flag,
  Timer,
  Hourglass,
  Gauge,
  Users,
  Phone,
  Navigation2,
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

function taxiIcon(status: DriverStatus, active: boolean) {
  const meta = driverStatusMeta[status];
  return divIcon(
    renderToStaticMarkup(
      <div
        className={`flex items-center justify-center rounded-full border-2 border-app shadow-lg ${meta.dot} ${
          active ? "ring-2 ring-accent" : ""
        }`}
        style={{ width: 26, height: 26 }}
      >
        <Car size={13} strokeWidth={2.5} className="text-app" />
      </div>
    ),
    26
  );
}

const ARROW_COLOR: Record<DeliveryStatus, string> = STATUS_STROKE;

function vehicleArrowIcon(status: DeliveryStatus, heading: number, active: boolean) {
  const color = ARROW_COLOR[status];
  return divIcon(
    renderToStaticMarkup(
      <div className="relative flex items-center justify-center" style={{ width: 28, height: 28 }}>
        {active && <div className="absolute inset-0 rounded-full bg-accent/25 ring-2 ring-accent" />}
        <div
          className="relative flex items-center justify-center drop-shadow-md"
          style={{ transform: `rotate(${heading}deg)` }}
        >
          <Navigation2 size={19} strokeWidth={1.5} fill={color} stroke="var(--color-app)" />
        </div>
      </div>
    ),
    28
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

  return (
    <div className="w-56">
      <div
        className="mb-2 flex items-center justify-between gap-2 rounded-t-md bg-black px-3 py-2"
        style={{ margin: "-0.75rem -0.85rem 0.5rem" }}
      >
        <span className="truncate text-sm font-semibold text-white">{driver.name}</span>
        {meta && (
          <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${meta.color} ${meta.bg}`}>
            {meta.label}
          </span>
        )}
      </div>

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

      <div className="mt-2 flex items-center gap-1.5 border-t border-border pt-2 text-xs text-text-secondary">
        <Phone size={11} className="text-accent" />
        {driver.phone}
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
  const initialCenter = useMemo<LatLng>(() => [depot.lat, depot.lng], [depot.lat, depot.lng]);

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

  const selectedBooking = selectedDeliveryId ? deliveries.find((d) => d.id === selectedDeliveryId) : null;
  const activeSuggestionInfo =
    nearestSuggestion && nearestSuggestion.bookingId === selectedDeliveryId
      ? routes.get(`${SUGGESTION_KEY_PREFIX}${nearestSuggestion.bookingId}`)
      : null;
  const selectedRouteInfo = selectedBooking ? routes.get(selectedBooking.id) : null;

  return (
    <div className="relative h-full w-full">
      <MapContainer center={initialCenter} zoom={12} scrollWheelZoom zoomControl={false} className="h-full w-full" ref={mapRef}>
        <ZoomControl position="topright" />
        <MapReady onReady={(map) => (mapRef.current = map)} />
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />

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

            let icon: L.DivIcon;
            let progress: number | null = null;

            if (isCarrying && job) {
              const route = routes.get(job.id);
              let heading: number;
              if (route && route.points.length > 1) {
                heading = headingAlongRoute(driverPos, route.points);
                progress = progressAlongRoute(driverPos, route.points);
              } else {
                heading = bearingBetween(driverPos, [job.pickupLat, job.pickupLng]);
              }
              icon = vehicleArrowIcon(job.status, heading, highlighted);
            } else {
              icon = taxiIcon(driver.status, highlighted);
            }

            return (
              <Marker key={driver.id} position={driverPos} icon={icon}>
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
          className="flex h-8 w-8 items-center justify-center rounded-md border border-border bg-panel text-text-secondary shadow-sm hover:text-text-primary"
        >
          <Maximize size={15} />
        </button>
        <button
          type="button"
          onClick={handleReset}
          title="Reset view"
          className="flex h-8 w-8 items-center justify-center rounded-md border border-border bg-panel text-text-secondary shadow-sm hover:text-text-primary"
        >
          <LocateFixed size={15} />
        </button>
      </div>
    </div>
  );
}
