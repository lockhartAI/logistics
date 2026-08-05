"use client";

import { useEffect, useRef, useState } from "react";
import { Locate, LocateFixed, Navigation2, AlertTriangle } from "lucide-react";
import { loadGoogleMaps } from "@/lib/googleMaps";
import type { DriverJob, DriverOffer, DriverProfile } from "@/lib/types";

type MapPhase = "idle" | "offer" | "to-pickup" | "arrived" | "to-destination";

function resolvePhase(job: DriverJob | null, offer: DriverOffer | null, arrived: boolean): MapPhase {
  if (offer) return "offer";
  if (!job) return "idle";
  if (job.status === "collected") return "to-destination";
  if (arrived) return "arrived";
  return "to-pickup";
}

// A simple top-down car silhouette as an SVG path, usable directly as a
// google.maps.Symbol so it rotates natively via the `rotation` property —
// no custom overlay/DOM marker machinery needed. Nose points up (north)
// at rotation 0, matching driver.heading's compass convention.
const CAR_PATH = "M -6 11 L -6 -4 Q -6 -11 0 -11 Q 6 -11 6 -4 L 6 11 Z";

const RING_COLOR: Record<"available" | "on-job" | "offline", string> = {
  available: "#34d399",
  "on-job": "#60a5fa",
  offline: "#94a3b8",
};

function carIcon(g: typeof google, status: DriverProfile["status"], heading: number): google.maps.Symbol {
  const color = status === "on-break" ? "#fb923c" : RING_COLOR[status as "available" | "on-job" | "offline"] ?? "#94a3b8";
  return {
    path: CAR_PATH,
    fillColor: "#f4f4f6",
    fillOpacity: 1,
    strokeColor: color,
    strokeWeight: 3,
    scale: 1.6,
    rotation: heading,
    anchor: new g.maps.Point(0, 0),
  };
}

function pinIcon(g: typeof google, color: string): google.maps.Symbol {
  return {
    path: g.maps.SymbolPath.CIRCLE,
    fillColor: color,
    fillOpacity: 1,
    strokeColor: "#ffffff",
    strokeWeight: 2,
    scale: 8,
  };
}

interface DriverMapProps {
  driver: DriverProfile;
  job: DriverJob | null;
  offer: DriverOffer | null;
  arrived: boolean;
  className?: string;
}

export function DriverMap({ driver, job, offer, arrived, className = "" }: DriverMapProps) {
  const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<google.maps.Map | null>(null);
  const carMarkerRef = useRef<google.maps.Marker | null>(null);
  const pickupMarkerRef = useRef<google.maps.Marker | null>(null);
  const destMarkerRef = useRef<google.maps.Marker | null>(null);
  const directionsRendererRef = useRef<google.maps.DirectionsRenderer | null>(null);
  const directionsServiceRef = useRef<google.maps.DirectionsService | null>(null);
  const followRef = useRef(true);

  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [routeInfo, setRouteInfo] = useState<{ distanceText: string; durationText: string } | null>(null);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [follow, setFollow] = useState(true);

  const phase = resolvePhase(job, offer, arrived);
  const activeJob = phase === "offer" ? offer?.job ?? null : job;

  // Pure derivation from props, not async state — computed here (not
  // inside the routing effect) so the effect never needs a synchronous
  // setState-then-bail for this specific precondition.
  const headingToDestination = phase === "to-destination";
  const routeTarget =
    phase === "idle" || !activeJob
      ? null
      : headingToDestination
        ? { lat: activeJob.lat, lng: activeJob.lng }
        : { lat: activeJob.pickupLat, lng: activeJob.pickupLng };
  const missingCoordsError =
    phase !== "idle" && activeJob && (routeTarget?.lat == null || routeTarget?.lng == null)
      ? headingToDestination
        ? "Missing destination coordinates."
        : "Missing pickup coordinates."
      : null;

  useEffect(() => {
    followRef.current = follow;
  }, [follow]);

  // Map + car marker + directions renderer are created exactly once — this
  // is a real google.maps.Map instance (not an image/iframe), initialised
  // as soon as the driver's own last-known position is available.
  useEffect(() => {
    // No state to set here for a missing key — the component returns its
    // own dedicated fallback UI for that case below, independent of this
    // effect (see the `if (!apiKey)` branch near the bottom of the file).
    if (!apiKey) return;
    if (driver.lat === null || driver.lng === null) return;

    let cancelled = false;
    loadGoogleMaps(apiKey)
      .then((g) => {
        if (cancelled || !containerRef.current || mapRef.current) return;
        const center = { lat: driver.lat as number, lng: driver.lng as number };
        const map = new g.maps.Map(containerRef.current, {
          center,
          zoom: 15,
          disableDefaultUI: true,
          zoomControl: true,
          clickableIcons: false,
        });
        mapRef.current = map;
        carMarkerRef.current = new g.maps.Marker({
          map,
          position: center,
          icon: carIcon(g, driver.status, driver.heading ?? 0),
          zIndex: 20,
        });
        directionsRendererRef.current = new g.maps.DirectionsRenderer({
          map,
          suppressMarkers: true,
          preserveViewport: true,
          polylineOptions: { strokeColor: "#60a5fa", strokeWeight: 5, strokeOpacity: 0.9 },
        });
        directionsServiceRef.current = new g.maps.DirectionsService();
        // A manual drag means the driver wants to look around — stop
        // fighting them with automatic re-centring until they tap the
        // re-centre button again.
        map.addListener("dragstart", () => setFollow(false));
        setReady(true);
      })
      .catch((err: unknown) => {
        console.error("[driver-map] Failed to initialise Google Map", err);
        if (cancelled) return;
        setLoadError(err instanceof Error ? err.message : "load-failed");
      });

    return () => {
      cancelled = true;
    };
    // Deliberately only re-runs if the API key changes — the map is
    // created once; subsequent driver position updates move the existing
    // marker/camera instead of recreating the map (see the effect below).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiKey]);

  // Own-vehicle marker + camera follow — driven purely by the driver prop
  // (which itself comes from GPS pings throttled in useDriverTelemetry, not
  // from this component), so this never triggers a database write.
  useEffect(() => {
    if (!ready || !mapRef.current || !carMarkerRef.current) return;
    if (driver.lat === null || driver.lng === null) return;
    const g = window.google;
    const position = { lat: driver.lat, lng: driver.lng };
    carMarkerRef.current.setPosition(position);
    carMarkerRef.current.setIcon(carIcon(g, driver.status, driver.heading ?? 0));
    if (followRef.current) mapRef.current.panTo(position);
  }, [ready, driver.lat, driver.lng, driver.heading, driver.status]);

  // Route + pickup/destination markers — recomputed whenever the phase or
  // the relevant job/offer coordinates change. No route is requested for
  // "idle" (no booking) or when the target has no coordinates yet.
  useEffect(() => {
    if (!ready || !mapRef.current) return;
    const g = window.google;
    const map = mapRef.current;

    pickupMarkerRef.current?.setMap(null);
    destMarkerRef.current?.setMap(null);
    pickupMarkerRef.current = null;
    destMarkerRef.current = null;
    directionsRendererRef.current?.setDirections({ routes: [] } as unknown as google.maps.DirectionsResult);
    setRouteInfo(null);
    setRouteError(null);

    if (phase === "idle" || !activeJob || !routeTarget || missingCoordsError) return;
    const target = routeTarget as { lat: number; lng: number };

    pickupMarkerRef.current = new g.maps.Marker({
      map,
      position: { lat: activeJob.pickupLat, lng: activeJob.pickupLng },
      icon: pinIcon(g, "#34d399"),
      title: "Pickup",
    });
    if (headingToDestination) {
      destMarkerRef.current = new g.maps.Marker({
        map,
        position: { lat: activeJob.lat, lng: activeJob.lng },
        icon: pinIcon(g, "#f87171"),
        title: "Destination",
      });
    }

    if (driver.lat === null || driver.lng === null || !directionsServiceRef.current) return;

    directionsServiceRef.current.route(
      {
        origin: { lat: driver.lat, lng: driver.lng },
        destination: target,
        travelMode: g.maps.TravelMode.DRIVING,
        drivingOptions: { departureTime: new Date(), trafficModel: g.maps.TrafficModel.BEST_GUESS },
      },
      (result, status) => {
        if (status !== g.maps.DirectionsStatus.OK || !result) {
          setRouteError(
            status === g.maps.DirectionsStatus.ZERO_RESULTS ? "No route could be found." : `Routing failed (${status}).`
          );
          return;
        }
        directionsRendererRef.current?.setDirections(result);
        const leg = result.routes[0]?.legs[0];
        if (leg) {
          setRouteInfo({
            distanceText: leg.distance?.text ?? "—",
            durationText: (leg.duration_in_traffic ?? leg.duration)?.text ?? "—",
          });
        }
        if (followRef.current) {
          map.fitBounds(result.routes[0].bounds, 60);
        }
      }
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, phase, activeJob?.id, activeJob?.pickupLat, activeJob?.pickupLng, activeJob?.lat, activeJob?.lng]);

  function handleRecentre() {
    setFollow(true);
    if (mapRef.current && driver.lat !== null && driver.lng !== null) {
      mapRef.current.panTo({ lat: driver.lat, lng: driver.lng });
      mapRef.current.setZoom(15);
    }
  }

  if (!apiKey) {
    return (
      <div className={`flex flex-col items-center justify-center gap-2 bg-black/40 text-center text-white/50 ${className}`}>
        <AlertTriangle size={20} className="text-amber-400" />
        {process.env.NODE_ENV === "production" ? (
          <p className="max-w-xs text-sm">The live map isn&apos;t available right now.</p>
        ) : (
          <p className="max-w-xs text-sm">
            Missing <code className="text-amber-300">NEXT_PUBLIC_GOOGLE_MAPS_API_KEY</code> — add it to .env.local to load the driver map.
          </p>
        )}
      </div>
    );
  }

  return (
    <div className={`overflow-hidden bg-black/40 ${className}`}>
      <div ref={containerRef} className="h-full w-full" />

      {!ready && !loadError && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/60 text-sm text-white/50">
          Loading map…
        </div>
      )}

      {loadError && loadError !== "missing-key" && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/60 px-6 text-center text-sm text-white/60">
          <AlertTriangle size={18} className="text-amber-400" />
          Couldn&apos;t load the map — check your connection.
        </div>
      )}

      {ready && phase === "idle" && (
        <div className="pointer-events-none absolute left-1/2 top-4 -translate-x-1/2 rounded-full bg-black/60 px-3 py-1.5 text-xs text-white/70">
          Waiting for a booking
        </div>
      )}

      {ready && routeInfo && (
        <div className="absolute left-3 top-4 flex items-center gap-3 rounded-xl bg-black/70 px-3 py-2 text-xs text-white">
          <span className="flex items-center gap-1 font-semibold">
            <Navigation2 size={12} className="text-emerald-400" />
            {routeInfo.durationText}
          </span>
          <span className="text-white/50">{routeInfo.distanceText}</span>
        </div>
      )}

      {ready && (missingCoordsError || routeError) && (
        <div className="absolute left-3 top-4 rounded-xl bg-black/70 px-3 py-2 text-xs text-amber-300">
          {missingCoordsError ?? routeError}
        </div>
      )}

      {ready && (
        <div className="absolute bottom-3 right-3 flex flex-col gap-1.5">
          <button
            type="button"
            onClick={handleRecentre}
            aria-label="Re-centre on my location"
            className={`flex h-11 w-11 items-center justify-center rounded-full border border-white/15 shadow-md ${follow ? "bg-emerald-500 text-black" : "bg-black/70 text-white/70"}`}
          >
            {follow ? <LocateFixed size={16} /> : <Locate size={16} />}
          </button>
        </div>
      )}
    </div>
  );
}
