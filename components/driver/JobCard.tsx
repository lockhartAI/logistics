import { AlertTriangle, CheckCircle2, Flag, Loader2, MapPin, Navigation2, Phone, Route, Users } from "lucide-react";
import type { DriverJob } from "@/lib/types";

export type CompletingState = "idle" | "pending" | "error";

interface JobCardProps {
  job: DriverJob;
  arrived: boolean;
  busy: boolean;
  completingState: CompletingState;
  queuedNote: string | null;
  onNavigate: () => void;
  onArrived: () => void;
  onCollected: () => void;
  onComplete: () => void;
}

function mapsUrl(lat: number, lng: number) {
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=driving`;
}

const STATUS_LABEL: Record<DriverJob["status"], string> = {
  incoming: "Incoming",
  searching: "Searching",
  assigned: "Assigned",
  "en-route": "En route",
  collected: "Passenger on board",
  completed: "Completed",
  cancelled: "Cancelled",
};

export function JobCard({ job, arrived, busy, completingState, queuedNote, onNavigate, onArrived, onCollected, onComplete }: JobCardProps) {
  const headingToPickup = job.status === "assigned" || (job.status === "en-route" && !arrived);
  const destinationPoint = headingToPickup ? { lat: job.pickupLat, lng: job.pickupLng } : { lat: job.lat, lng: job.lng };

  return (
    <div className="flex flex-col gap-4 rounded-3xl border border-white/10 bg-white/[0.04] p-5">
      <div className="flex items-center justify-between">
        <span className="font-mono text-xs text-white/40">{job.reference}</span>
        <span className="rounded-full bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-400">
          {STATUS_LABEL[job.status]}
        </span>
      </div>

      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-lg font-semibold">{job.customer}</p>
          <p className="flex items-center gap-1.5 text-xs text-white/50">
            <Users size={12} />
            {job.passengerCount} {job.passengerCount === 1 ? "passenger" : "passengers"}
          </p>
        </div>
        {job.callerPhone && (
          <a
            href={`tel:${job.callerPhone}`}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/10 active:bg-white/20"
            aria-label={`Call ${job.customer}`}
          >
            <Phone size={17} />
          </a>
        )}
      </div>

      <div className="space-y-2.5 rounded-2xl bg-black/40 p-4 text-sm">
        <p className="flex items-start gap-2.5">
          <Flag size={15} className="mt-0.5 shrink-0 text-emerald-400" />
          <span className="min-w-0">
            <span className="block text-white/40 text-[11px] uppercase tracking-wide">Pickup</span>
            <span className="block">{job.pickupAddress || job.pickupSuburb}</span>
          </span>
        </p>
        <p className="flex items-start gap-2.5">
          <MapPin size={15} className="mt-0.5 shrink-0 text-white/50" />
          <span className="min-w-0">
            <span className="block text-white/40 text-[11px] uppercase tracking-wide">Destination</span>
            <span className="block">{job.destination}</span>
          </span>
        </p>
        <p className="flex items-center gap-2.5 text-white/50">
          <Route size={15} className="shrink-0" />
          <span className="text-xs">
            {job.status === "assigned" && job.distanceToPickupKm !== null
              ? `${job.distanceToPickupKm} km to pickup`
              : `${job.distanceKm} km trip`}
          </span>
        </p>
        {job.specialInstructions && (
          <p className="flex items-start gap-2.5 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs text-white/70">
            <AlertTriangle size={13} className="mt-0.5 shrink-0 text-amber-300" />
            {job.specialInstructions}
          </p>
        )}
      </div>

      <button
        type="button"
        onClick={() => {
          window.open(mapsUrl(destinationPoint.lat, destinationPoint.lng), "_blank", "noopener,noreferrer");
        }}
        className="flex min-h-[48px] items-center justify-center gap-2 rounded-2xl border border-white/15 text-sm font-medium text-white/80 active:bg-white/5"
      >
        <Navigation2 size={16} />
        Open in Maps
      </button>

      {job.status === "assigned" && (
        <PrimaryButton busy={busy} onClick={onNavigate} icon={<Navigation2 size={18} />} label="Navigate to Pickup" />
      )}
      {job.status === "en-route" && !arrived && (
        <PrimaryButton busy={busy} onClick={onArrived} icon={<MapPin size={18} />} label="Arrived" />
      )}
      {job.status === "en-route" && arrived && (
        <PrimaryButton busy={busy} onClick={onCollected} icon={<Users size={18} />} label="Passenger On Board" />
      )}
      {job.status === "collected" && (
        <PrimaryButton
          busy={busy}
          onClick={onComplete}
          icon={<CheckCircle2 size={18} />}
          label="Complete Trip"
          tone={completingState === "error" ? "error" : "default"}
        />
      )}

      {completingState === "error" && (
        <p className="flex items-center gap-1.5 text-xs text-red-400">
          <AlertTriangle size={12} />
          Couldn&apos;t confirm completion — tap Complete Trip to try again.
        </p>
      )}
      {queuedNote && <p className="text-xs text-amber-300">{queuedNote} — will sync when you&apos;re back online.</p>}
    </div>
  );
}

function PrimaryButton({
  busy,
  onClick,
  icon,
  label,
  tone = "default",
}: {
  busy: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
  tone?: "default" | "error";
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      className={`flex min-h-[56px] items-center justify-center gap-2.5 rounded-2xl text-base font-semibold text-black transition-transform active:scale-[0.98] disabled:opacity-70 ${
        !busy && tone === "default" ? "driver-pulse" : ""
      } ${tone === "error" ? "bg-red-400 active:bg-red-300" : "bg-emerald-500 active:bg-emerald-400"}`}
    >
      {busy ? <Loader2 size={19} className="animate-spin" /> : icon}
      {label}
    </button>
  );
}
