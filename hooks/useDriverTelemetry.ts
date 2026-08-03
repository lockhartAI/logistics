"use client";

import { useEffect, useRef, useState } from "react";
import { sendLocationUpdate } from "@/lib/driver/api";
import { haversineKm } from "@/lib/geo";

export type GeoPermissionState = "unknown" | "granted" | "denied" | "unavailable";

export interface DriverTelemetryPoint {
  lat: number;
  lng: number;
  heading: number | null;
  speed: number | null;
  accuracy: number;
}

export interface DriverTelemetryState {
  permission: GeoPermissionState;
  tracking: boolean;
  lastPosition: DriverTelemetryPoint | null;
  poorAccuracy: boolean;
  error: string | null;
}

const MIN_INTERVAL_MS = 8_000;
const MIN_DISTANCE_KM = 0.02; // ~20m
const POOR_ACCURACY_METERS = 100;

function hasGeolocation() {
  return typeof navigator !== "undefined" && "geolocation" in navigator;
}

// Watches the device's GPS via navigator.geolocation.watchPosition and
// pushes throttled updates to /api/driver/location. Only actually starts
// watching (and therefore only prompts for location permission) while
// `active` is true — the caller is expected to flip that on exactly when
// the driver presses Online, never before, and to flip it off immediately
// on Offline or sign-out.
export function useDriverTelemetry(driverId: string, active: boolean): DriverTelemetryState {
  // Fixed, SSR-safe default (always "unknown"/no error) — `navigator`
  // doesn't exist on the server, so deriving this via a lazy useState
  // initializer would make the client's first real render diverge from the
  // server-rendered HTML and trigger a hydration mismatch. The effect
  // below determines real support/permission after mount instead.
  const [state, setState] = useState<DriverTelemetryState>({
    permission: "unknown",
    tracking: false,
    lastPosition: null,
    poorAccuracy: false,
    error: null,
  });

  const lastSentRef = useRef<{ lat: number; lng: number; at: number } | null>(null);

  useEffect(() => {
    if (!active) return;

    if (!hasGeolocation()) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- hydration-safety, see note above
      setState((s) => ({ ...s, permission: "unavailable", error: "Location isn't supported on this device." }));
      return;
    }

    const watchId = navigator.geolocation.watchPosition(
      (position) => {
        const { latitude, longitude, heading, speed, accuracy } = position.coords;
        setState({
          permission: "granted",
          tracking: true,
          error: null,
          poorAccuracy: accuracy > POOR_ACCURACY_METERS,
          lastPosition: { lat: latitude, lng: longitude, heading: heading ?? null, speed: speed ?? null, accuracy },
        });

        const now = Date.now();
        const last = lastSentRef.current;
        const movedKm = last ? haversineKm({ lat: last.lat, lng: last.lng }, { lat: latitude, lng: longitude }) : Infinity;
        const elapsedMs = last ? now - last.at : Infinity;
        if (elapsedMs < MIN_INTERVAL_MS && movedKm < MIN_DISTANCE_KM) return;

        lastSentRef.current = { lat: latitude, lng: longitude, at: now };
        void sendLocationUpdate(driverId, { lat: latitude, lng: longitude, heading: heading ?? null, speed: speed ?? null });
      },
      (err) => {
        setState((s) => ({
          ...s,
          tracking: false,
          permission: err.code === err.PERMISSION_DENIED ? "denied" : s.permission,
          error:
            err.code === err.PERMISSION_DENIED
              ? "Location permission denied — enable it in your browser or device settings to go online."
              : err.code === err.POSITION_UNAVAILABLE
                ? "Couldn't determine your location. Check your GPS signal."
                : "Location request timed out.",
        }));
      },
      { enableHighAccuracy: true, maximumAge: 5_000, timeout: 20_000 }
    );

    // Runs both on unmount and whenever `active`/`driverId` change (i.e.
    // right before the next effect run) — this is what resets `tracking`
    // to false the instant the driver goes offline, without a synchronous
    // setState in the effect body itself.
    return () => {
      navigator.geolocation.clearWatch(watchId);
      setState((s) => (s.tracking ? { ...s, tracking: false } : s));
    };
  }, [active, driverId]);

  return state;
}
