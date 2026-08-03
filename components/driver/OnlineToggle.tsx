import { Loader2, Power } from "lucide-react";
import type { DriverStatus } from "@/lib/types";

interface OnlineToggleProps {
  status: DriverStatus;
  busy: boolean;
  onToggle: () => void;
}

export function OnlineToggle({ status, busy, onToggle }: OnlineToggleProps) {
  const isOnJob = status === "on-job";
  const isAvailable = status === "available";
  const disabled = busy || isOnJob;

  const label = isOnJob ? "On a trip" : isAvailable ? "Online" : "Offline";
  const sublabel = isOnJob
    ? "Finish this trip to go offline"
    : isAvailable
      ? "Tap to go offline"
      : "Tap to start receiving jobs";

  return (
    <button
      type="button"
      onClick={onToggle}
      disabled={disabled}
      aria-pressed={isAvailable || isOnJob}
      className={`relative flex min-h-[104px] w-full flex-col items-center justify-center gap-1.5 rounded-3xl border transition-colors ${
        isAvailable || isOnJob
          ? "border-emerald-400/40 bg-emerald-500/15"
          : "border-white/10 bg-white/5"
      } ${disabled ? "opacity-90" : "active:bg-white/10"}`}
    >
      <span className="flex items-center gap-2">
        <span
          className={`flex h-9 w-9 items-center justify-center rounded-full ${
            isAvailable || isOnJob ? "bg-emerald-500 text-black driver-pulse" : "bg-white/10 text-white/60"
          }`}
        >
          {busy ? <Loader2 size={18} className="animate-spin" /> : <Power size={18} strokeWidth={2.5} />}
        </span>
        <span className="text-2xl font-semibold tracking-tight">{label}</span>
      </span>
      <span className="text-xs text-white/50">{sublabel}</span>
    </button>
  );
}
