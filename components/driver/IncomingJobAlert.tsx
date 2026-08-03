import { Loader2, MapPin, Navigation2, Users, X } from "lucide-react";
import type { DriverOffer } from "@/lib/types";

interface IncomingJobAlertProps {
  offer: DriverOffer;
  busy: "accept" | "reject" | null;
  onAccept: () => void;
  onReject: () => void;
}

export function IncomingJobAlert({ offer, busy, onAccept, onReject }: IncomingJobAlertProps) {
  const { job } = offer;

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black driver-safe-top driver-safe-bottom driver-safe-x">
      <div className="driver-alert-in flex flex-1 flex-col justify-between px-6 py-8">
        <div className="flex flex-col items-center gap-2 text-center">
          <span className="driver-pulse flex h-14 w-14 items-center justify-center rounded-full bg-emerald-500 text-black">
            <Navigation2 size={24} />
          </span>
          <p className="mt-2 text-sm font-semibold uppercase tracking-widest text-emerald-400">New job</p>
          {offer.distanceKm !== null && <p className="text-3xl font-bold">{offer.distanceKm} km away</p>}
        </div>

        <div className="space-y-3 rounded-3xl border border-white/10 bg-white/[0.05] p-5">
          <p className="flex items-center gap-2 text-sm text-white/50">
            <Users size={14} />
            {job.passengerCount} {job.passengerCount === 1 ? "passenger" : "passengers"}
          </p>
          <p className="flex items-start gap-2.5">
            <MapPin size={16} className="mt-0.5 shrink-0 text-emerald-400" />
            <span>
              <span className="block text-[11px] uppercase tracking-wide text-white/40">Pickup</span>
              <span className="block text-base">{job.pickupAddress || job.pickupSuburb}</span>
            </span>
          </p>
          <p className="flex items-start gap-2.5">
            <MapPin size={16} className="mt-0.5 shrink-0 text-white/50" />
            <span>
              <span className="block text-[11px] uppercase tracking-wide text-white/40">Destination</span>
              <span className="block text-base">{job.destination}</span>
            </span>
          </p>
        </div>

        <div className="flex flex-col gap-3">
          <button
            type="button"
            onClick={onAccept}
            disabled={busy !== null}
            className="flex min-h-[64px] items-center justify-center gap-2.5 rounded-2xl bg-emerald-500 text-lg font-bold text-black active:bg-emerald-400 disabled:opacity-70"
          >
            {busy === "accept" ? <Loader2 size={22} className="animate-spin" /> : null}
            Accept
          </button>
          <button
            type="button"
            onClick={onReject}
            disabled={busy !== null}
            className="flex min-h-[56px] items-center justify-center gap-2 rounded-2xl border border-white/15 text-base font-medium text-white/70 active:bg-white/5 disabled:opacity-70"
          >
            {busy === "reject" ? <Loader2 size={18} className="animate-spin" /> : <X size={16} />}
            Reject
          </button>
        </div>
      </div>
    </div>
  );
}
