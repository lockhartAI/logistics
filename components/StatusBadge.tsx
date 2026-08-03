import { deliveryStatusMeta, driverStatusMeta } from "@/lib/status";
import type { DeliveryStatus, DriverStatus } from "@/lib/types";

export function DeliveryStatusBadge({ status }: { status: DeliveryStatus }) {
  const meta = deliveryStatusMeta[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium ${meta.color} ${meta.bg}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
      {meta.label}
    </span>
  );
}

export function DriverStatusBadge({ status }: { status: DriverStatus }) {
  const meta = driverStatusMeta[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium ${meta.color} ${meta.bg}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
      {meta.label}
    </span>
  );
}
