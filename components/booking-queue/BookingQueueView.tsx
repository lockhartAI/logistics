"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Search, Loader2, AlertCircle } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { deliveryStatusMeta, priorityMeta } from "@/lib/status";
import { inputClass, selectClass } from "@/lib/ui-classes";
import { CallButton } from "@/components/softphone/CallButton";
import type { Delivery, DeliveryStatus, Driver } from "@/lib/types";

const statusOptions: DeliveryStatus[] = [
  "incoming",
  "searching",
  "assigned",
  "en-route",
  "collected",
  "completed",
  "cancelled",
];

const tabs: { key: DeliveryStatus | "all"; label: string }[] = [
  { key: "all", label: "All" },
  { key: "incoming", label: "Incoming" },
  { key: "searching", label: "Searching" },
  { key: "assigned", label: "Assigned" },
  { key: "en-route", label: "En Route" },
  { key: "collected", label: "Collected" },
  { key: "completed", label: "Completed" },
  { key: "cancelled", label: "Cancelled" },
];

interface BookingQueueViewProps {
  initialDeliveries: Delivery[];
  drivers: Driver[];
}

export function BookingQueueView({ initialDeliveries, drivers }: BookingQueueViewProps) {
  const router = useRouter();
  const [deliveries, setDeliveries] = useState(initialDeliveries);
  const [search, setSearch] = useState("");
  const [activeTab, setActiveTab] = useState<DeliveryStatus | "all">("all");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rowError, setRowError] = useState<{ id: string; message: string } | null>(null);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return deliveries.filter((d) => {
      if (activeTab !== "all" && d.status !== activeTab) return false;
      if (!term) return true;
      return (
        d.reference.toLowerCase().includes(term) ||
        d.customer.toLowerCase().includes(term) ||
        d.destination.toLowerCase().includes(term) ||
        d.suburb.toLowerCase().includes(term)
      );
    });
  }, [deliveries, search, activeTab]);

  async function logHistory(deliveryId: string, status: DeliveryStatus, note?: string) {
    const supabase = createClient();
    await supabase.from("delivery_status_history").insert({
      delivery_id: deliveryId,
      status,
      note: note ?? null,
    });
  }

  async function handleAssign(deliveryId: string, driverId: string) {
    setBusyId(deliveryId);
    setRowError(null);
    const supabase = createClient();

    try {
      if (driverId === "") {
        const { error } = await supabase
          .from("deliveries")
          .update({ driver_id: null, vehicle_id: null })
          .eq("id", deliveryId);
        if (error) throw error;
        setDeliveries((prev) =>
          prev.map((d) => (d.id === deliveryId ? { ...d, driverId: null, vehicleId: null } : d))
        );
        return;
      }

      const { data: vehicle, error: vehicleError } = await supabase
        .from("vehicles")
        .select("id")
        .eq("driver_id", driverId)
        .maybeSingle();
      if (vehicleError) throw vehicleError;

      const delivery = deliveries.find((d) => d.id === deliveryId);
      const nextStatus: DeliveryStatus =
        delivery && delivery.status === "incoming" ? "assigned" : delivery!.status;

      const { error } = await supabase
        .from("deliveries")
        .update({ driver_id: driverId, vehicle_id: vehicle?.id ?? null, status: nextStatus })
        .eq("id", deliveryId);
      if (error) throw error;

      const driverName = drivers.find((d) => d.id === driverId)?.name ?? "driver";
      await logHistory(deliveryId, nextStatus, `Assigned to ${driverName}`);

      setDeliveries((prev) =>
        prev.map((d) =>
          d.id === deliveryId
            ? { ...d, driverId, vehicleId: vehicle?.id ?? null, status: nextStatus }
            : d
        )
      );
      router.refresh();
    } catch (err) {
      setRowError({ id: deliveryId, message: err instanceof Error ? err.message : "Update failed" });
    } finally {
      setBusyId(null);
    }
  }

  async function handleStatusChange(deliveryId: string, status: DeliveryStatus) {
    setBusyId(deliveryId);
    setRowError(null);
    const supabase = createClient();

    try {
      const { error } = await supabase.from("deliveries").update({ status }).eq("id", deliveryId);
      if (error) throw error;
      await logHistory(deliveryId, status);
      setDeliveries((prev) => prev.map((d) => (d.id === deliveryId ? { ...d, status } : d)));
      router.refresh();
    } catch (err) {
      setRowError({ id: deliveryId, message: err instanceof Error ? err.message : "Update failed" });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <main className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden bg-app p-3 md:p-4">
      <div className="shrink-0">
        <h1 className="text-lg font-semibold text-text-primary">Booking Queue</h1>
        <p className="text-sm text-text-secondary">
          Search, filter, assign and update every taxi booking.
        </p>
      </div>

      <div className="flex shrink-0 flex-col gap-2.5 sm:flex-row sm:items-center">
        <div className="relative flex-1 sm:max-w-sm">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search reference, customer, address…"
            className={`${inputClass} pl-9`}
          />
        </div>
        <div className="flex gap-1 overflow-x-auto scroll-thin">
          {tabs.map((tab) => {
            const isActive = activeTab === tab.key;
            const count =
              tab.key === "all" ? deliveries.length : deliveries.filter((d) => d.status === tab.key).length;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`shrink-0 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  isActive
                    ? "bg-accent-soft text-accent"
                    : "border border-border text-text-secondary hover:bg-panel-elevated hover:text-text-primary"
                }`}
              >
                {tab.label} <span className="opacity-70">{count}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="min-h-0 min-w-0 flex-1 overflow-auto scroll-thin rounded-lg border border-border bg-panel shadow-sm">
        <table className="w-full min-w-[840px] border-collapse text-left text-sm">
          <thead className="sticky top-0 z-10 bg-panel-elevated text-xs text-text-muted">
            <tr>
              <th className="px-4 py-2.5 font-medium">Reference</th>
              <th className="px-4 py-2.5 font-medium">Customer</th>
              <th className="px-4 py-2.5 font-medium">Pickup → Destination</th>
              <th className="px-4 py-2.5 font-medium">Priority</th>
              <th className="px-4 py-2.5 font-medium">Driver</th>
              <th className="px-4 py-2.5 font-medium">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {filtered.map((job) => (
              <tr key={job.id} className="hover:bg-panel-inset">
                <td className="px-4 py-2.5 font-mono text-xs text-text-secondary">{job.reference}</td>
                <td className="px-4 py-2.5 text-text-primary">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate">{job.customer}</span>
                    <CallButton phoneNumber={job.callerPhone} label={job.customer} />
                  </div>
                </td>
                <td className="max-w-[260px] truncate px-4 py-2.5 text-text-secondary">
                  {job.pickupSuburb} → {job.suburb}
                </td>
                <td className={`px-4 py-2.5 ${priorityMeta[job.priority].color}`}>
                  {priorityMeta[job.priority].label}
                </td>
                <td className="px-4 py-2.5">
                  <div className="flex items-center gap-1.5">
                    <select
                      className={selectClass}
                      value={job.driverId ?? ""}
                      disabled={busyId === job.id}
                      onChange={(e) => handleAssign(job.id, e.target.value)}
                    >
                      <option value="">Unassigned</option>
                      {drivers.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                    {job.driverId && (
                      <CallButton
                        phoneNumber={drivers.find((d) => d.id === job.driverId)?.phone}
                        label={drivers.find((d) => d.id === job.driverId)?.name}
                      />
                    )}
                  </div>
                </td>
                <td className="px-4 py-2.5">
                  <div className="flex items-center gap-2">
                    <select
                      className={selectClass}
                      value={job.status}
                      disabled={busyId === job.id}
                      onChange={(e) => handleStatusChange(job.id, e.target.value as DeliveryStatus)}
                    >
                      {statusOptions.map((s) => (
                        <option key={s} value={s}>
                          {deliveryStatusMeta[s].label}
                        </option>
                      ))}
                    </select>
                    {busyId === job.id && <Loader2 size={14} className="animate-spin text-text-muted" />}
                  </div>
                  {rowError?.id === job.id && (
                    <p className="mt-1 flex items-center gap-1 text-[11px] text-status-red">
                      <AlertCircle size={11} />
                      {rowError.message}
                    </p>
                  )}
                </td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-sm text-text-muted">
                  No bookings match your search.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </main>
  );
}
