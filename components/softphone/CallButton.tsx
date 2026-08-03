"use client";

import { Phone } from "lucide-react";
import { isCallActive, useSoftPhoneContext } from "./SoftPhoneProvider";

interface CallButtonProps {
  phoneNumber: string | null | undefined;
  label?: string;
  size?: "sm" | "md";
  className?: string;
}

// Drop-in call trigger for booking, passenger and driver records — reads
// the shared softphone from context, so it works anywhere inside AppShell
// without wiring props through every panel.
export function CallButton({ phoneNumber, label, size = "sm", className = "" }: CallButtonProps) {
  const { dial, status } = useSoftPhoneContext();

  if (!phoneNumber) return null;

  const disabled = isCallActive(status) || status === "not-configured" || status === "unsupported" || status === "initializing";
  const dimension = size === "sm" ? "h-6 w-6" : "h-8 w-8";
  const iconSize = size === "sm" ? 11 : 13;

  const disabledReason =
    status === "not-configured"
      ? "Softphone isn't configured yet"
      : status === "unsupported"
        ? "Softphone isn't supported in this browser"
        : status === "initializing"
          ? "Softphone is starting up"
          : "Softphone is busy on another call";

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        dial(phoneNumber, label);
      }}
      disabled={disabled}
      title={disabled ? disabledReason : `Call ${phoneNumber}`}
      aria-label={`Call ${label ?? phoneNumber}`}
      className={`flex shrink-0 items-center justify-center rounded-full border border-border bg-panel text-status-green transition-colors hover:bg-status-green-soft disabled:cursor-not-allowed disabled:opacity-40 ${dimension} ${className}`}
    >
      <Phone size={iconSize} strokeWidth={2.5} />
    </button>
  );
}
