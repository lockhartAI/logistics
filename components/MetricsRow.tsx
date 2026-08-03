import { Car, UserCheck, Search, CheckCircle2 } from "lucide-react";
import type { Delivery, Driver } from "@/lib/types";

interface MetricsRowProps {
  drivers: Driver[];
  deliveries: Delivery[];
}

export function MetricsRow({ drivers, deliveries }: MetricsRowProps) {
  const summaryMetrics = {
    activeTrips: deliveries.filter((d) => ["assigned", "en-route", "collected"].includes(d.status)).length,
    availableDrivers: drivers.filter((d) => d.status === "available").length,
    searching: deliveries.filter((d) => d.status === "searching" || d.status === "incoming").length,
    completedToday: deliveries.filter((d) => d.status === "completed").length,
  };

  const metrics = [
    {
      label: "Active Trips",
      value: summaryMetrics.activeTrips,
      icon: Car,
      tone: "text-status-blue",
      toneBg: "bg-status-blue-soft",
    },
    {
      label: "Available Drivers",
      value: summaryMetrics.availableDrivers,
      icon: UserCheck,
      tone: "text-status-green",
      toneBg: "bg-status-green-soft",
    },
    {
      label: "Awaiting Dispatch",
      value: summaryMetrics.searching,
      icon: Search,
      tone: "text-status-orange",
      toneBg: "bg-status-orange-soft",
    },
    {
      label: "Completed Today",
      value: summaryMetrics.completedToday,
      icon: CheckCircle2,
      tone: "text-accent",
      toneBg: "bg-accent-soft",
    },
  ];

  return (
    <div className="grid shrink-0 grid-cols-2 gap-3 border-b border-border bg-app px-3 py-3 lg:grid-cols-4 md:px-4">
      {metrics.map((m) => (
        <div
          key={m.label}
          className="flex items-center gap-3 rounded-lg border border-border bg-panel px-3.5 py-3 shadow-sm"
        >
          <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-md ${m.toneBg} ${m.tone}`}>
            <m.icon size={18} strokeWidth={2.2} />
          </div>
          <div className="min-w-0">
            <p className="text-xl font-semibold leading-tight text-text-primary tabular-nums">
              {m.value}
            </p>
            <p className="truncate text-xs text-text-secondary">{m.label}</p>
          </div>
        </div>
      ))}
    </div>
  );
}
