"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, XCircle } from "lucide-react";
import { setDriverStatus } from "@/lib/driver/api";
import { DriverShell } from "./DriverShell";
import type { DriverStatus } from "@/lib/types";

export interface JobHistoryEntry {
  id: string;
  reference: string;
  status: "completed" | "cancelled";
  customer: string;
  pickupSuburb: string;
  suburb: string;
  updatedAt: string;
}

interface JobHistoryViewProps {
  driverId: string;
  driverName: string;
  driverInitials: string;
  vehicleModel: string | null;
  vehicleRego: string | null;
  status: DriverStatus;
  dispatcherPhone: string | null;
  entries: JobHistoryEntry[];
}

export function JobHistoryView({
  driverId,
  driverName,
  driverInitials,
  vehicleModel,
  vehicleRego,
  status: initialStatus,
  dispatcherPhone,
  entries,
}: JobHistoryViewProps) {
  const [status, setStatus] = useState(initialStatus);
  const [statusBusy, setStatusBusy] = useState(false);
  const [online, setOnline] = useState(true);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- hydration-safety: navigator.onLine is undefined during SSR
    setOnline(navigator.onLine);
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  async function handleToggleOnline() {
    if (status === "on-job") return;
    const next = status === "available" ? "offline" : "available";
    setStatusBusy(true);
    setStatus(next);
    const result = await setDriverStatus(driverId, next);
    setStatusBusy(false);
    if (!result.ok && !result.queued) setStatus(initialStatus);
  }

  return (
    <DriverShell
      driverName={driverName}
      driverInitials={driverInitials}
      vehicleModel={vehicleModel}
      vehicleRego={vehicleRego}
      status={status}
      online={online}
      statusBusy={statusBusy}
      onToggleOnline={handleToggleOnline}
      dispatcherPhone={dispatcherPhone}
    >
      <main className="flex-1 overflow-y-auto scroll-thin px-4 py-4 driver-safe-top driver-safe-x md:px-8 md:py-6">
        <div className="mx-auto flex max-w-2xl flex-col gap-3">
          <h1 className="text-lg font-semibold">Job history</h1>
          {entries.length === 0 && <p className="text-sm text-white/40">No completed or cancelled trips yet.</p>}
          <ul className="flex flex-col gap-2">
            {entries.map((entry) => (
              <li key={entry.id} className="flex items-start gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-3.5">
                {entry.status === "completed" ? (
                  <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-emerald-400" />
                ) : (
                  <XCircle size={18} className="mt-0.5 shrink-0 text-red-400" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs text-white/40">{entry.reference}</span>
                    <span className="text-xs text-white/40">{new Date(entry.updatedAt).toLocaleDateString()}</span>
                  </div>
                  <p className="mt-0.5 truncate text-sm font-medium">{entry.customer}</p>
                  <p className="truncate text-xs text-white/50">
                    {entry.pickupSuburb} → {entry.suburb}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </main>
    </DriverShell>
  );
}
