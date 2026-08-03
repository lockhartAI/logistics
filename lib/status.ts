import type { DeliveryStatus, DriverStatus, VehicleOperationalStatus, VehicleType } from "./types";

export const deliveryStatusMeta: Record<
  DeliveryStatus,
  { label: string; color: string; bg: string; dot: string }
> = {
  incoming: {
    label: "Incoming",
    color: "text-status-slate",
    bg: "bg-status-slate-soft",
    dot: "bg-status-slate",
  },
  searching: {
    label: "Searching",
    color: "text-status-orange",
    bg: "bg-status-orange-soft",
    dot: "bg-status-orange",
  },
  assigned: {
    label: "Assigned",
    color: "text-status-blue",
    bg: "bg-status-blue-soft",
    dot: "bg-status-blue",
  },
  "en-route": {
    label: "Driver En Route",
    color: "text-status-blue",
    bg: "bg-status-blue-soft",
    dot: "bg-status-blue",
  },
  collected: {
    label: "Passenger Collected",
    color: "text-status-blue",
    bg: "bg-status-blue-soft",
    dot: "bg-status-blue",
  },
  completed: {
    label: "Completed",
    color: "text-status-green",
    bg: "bg-status-green-soft",
    dot: "bg-status-green",
  },
  cancelled: {
    label: "Cancelled",
    color: "text-status-red",
    bg: "bg-status-red-soft",
    dot: "bg-status-red",
  },
};

export const driverStatusMeta: Record<
  DriverStatus,
  { label: string; color: string; bg: string; dot: string }
> = {
  available: {
    label: "Available",
    color: "text-status-green",
    bg: "bg-status-green-soft",
    dot: "bg-status-green",
  },
  "on-job": {
    label: "Busy",
    color: "text-status-blue",
    bg: "bg-status-blue-soft",
    dot: "bg-status-blue",
  },
  "on-break": {
    label: "On Break",
    color: "text-status-orange",
    bg: "bg-status-orange-soft",
    dot: "bg-status-orange",
  },
  offline: {
    label: "Offline",
    color: "text-status-slate",
    bg: "bg-status-slate-soft",
    dot: "bg-status-slate",
  },
};

export const priorityMeta: Record<
  "standard" | "express" | "critical",
  { label: string; color: string }
> = {
  standard: { label: "Standard", color: "text-text-secondary" },
  express: { label: "Priority", color: "text-status-blue" },
  critical: { label: "Urgent", color: "text-status-red" },
};

export const vehicleTypeLabel: Record<VehicleType, string> = {
  sedan: "Sedan",
  suv: "SUV",
  wagon: "Wagon",
  "maxi-van": "Maxi Taxi",
  "wheelchair-accessible": "Wheelchair Accessible",
};

export const vehicleStatusMeta: Record<
  VehicleOperationalStatus,
  { label: string; color: string; bg: string; dot: string }
> = {
  available: {
    label: "Available",
    color: "text-status-green",
    bg: "bg-status-green-soft",
    dot: "bg-status-green",
  },
  active: {
    label: "Active",
    color: "text-status-blue",
    bg: "bg-status-blue-soft",
    dot: "bg-status-blue",
  },
  maintenance: {
    label: "Maintenance",
    color: "text-status-orange",
    bg: "bg-status-orange-soft",
    dot: "bg-status-orange",
  },
  offline: {
    label: "Offline",
    color: "text-status-slate",
    bg: "bg-status-slate-soft",
    dot: "bg-status-slate",
  },
};
