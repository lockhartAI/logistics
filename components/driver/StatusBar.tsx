import { AlertTriangle, MapPin, MapPinOff, Wifi, WifiOff } from "lucide-react";
import type { DriverTelemetryState } from "@/hooks/useDriverTelemetry";

interface StatusBarProps {
  telemetry: DriverTelemetryState;
  online: boolean;
  trackingWanted: boolean;
}

export function StatusBar({ telemetry, online, trackingWanted }: StatusBarProps) {
  const gpsLabel = !trackingWanted
    ? "GPS idle"
    : telemetry.permission === "denied"
      ? "Location denied"
      : telemetry.permission === "unavailable"
        ? "Location unavailable"
        : telemetry.tracking
          ? telemetry.poorAccuracy
            ? "Weak GPS signal"
            : "GPS locked"
          : "Finding GPS…";

  const gpsOk = trackingWanted && telemetry.tracking && !telemetry.poorAccuracy && telemetry.permission !== "denied";
  const gpsWarn = trackingWanted && (telemetry.poorAccuracy || (!telemetry.tracking && telemetry.permission !== "unknown"));

  return (
    <div className="flex items-center justify-between gap-3 px-5 py-2.5 text-xs">
      <span
        className={`flex items-center gap-1.5 ${gpsOk ? "text-emerald-400" : gpsWarn || telemetry.permission === "denied" ? "text-amber-300" : "text-white/40"}`}
      >
        {telemetry.permission === "denied" || telemetry.permission === "unavailable" ? <MapPinOff size={13} /> : <MapPin size={13} />}
        {gpsLabel}
      </span>
      <span className={`flex items-center gap-1.5 ${online ? "text-white/40" : "text-amber-300"}`}>
        {online ? <Wifi size={13} /> : <WifiOff size={13} />}
        {online ? "Connected" : "Offline"}
      </span>
      {telemetry.error && (
        <span className="flex items-center gap-1 text-amber-300">
          <AlertTriangle size={12} />
        </span>
      )}
    </div>
  );
}
