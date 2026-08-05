export type DeliveryStatus =
  | "incoming"
  | "searching"
  | "assigned"
  | "en-route"
  | "collected"
  | "completed"
  | "cancelled";

export type DriverStatus = "available" | "on-job" | "on-break" | "offline";

export type VehicleType = "sedan" | "suv" | "wagon" | "maxi-van" | "wheelchair-accessible";

export type VehicleOperationalStatus = "available" | "active" | "maintenance" | "offline";

export type BookingSource = "phone" | "operator" | "online";

export interface Depot {
  id: string;
  name: string;
  address: string;
  suburb: string;
  state: string;
  postcode: string | null;
  lat: number;
  lng: number;
}

export interface Delivery {
  id: string;
  reference: string;
  status: DeliveryStatus;
  priority: "standard" | "express" | "critical";
  source: BookingSource;
  origin: string;
  customer: string;
  callerPhone: string | null;
  pickupAddress: string;
  pickupSuburb: string;
  pickupLat: number;
  pickupLng: number;
  destination: string;
  suburb: string;
  state: string;
  lat: number;
  lng: number;
  driverId: string | null;
  vehicleId: string | null;
  distanceKm: number;
  distanceToPickupKm: number | null;
  etaMinutes: number | null;
  scheduledWindow: string;
  requestedPickupAt: string | null;
  passengerCount: number;
  specialInstructions: string | null;
  delayReason?: string;
}

export interface Driver {
  id: string;
  name: string;
  initials: string;
  status: DriverStatus;
  vehicleType: VehicleType;
  vehicleModel: string | null;
  vehicleRego: string;
  fuelLevelPct: number | null;
  wheelchairAccessible: boolean;
  location: string;
  lat: number | null;
  lng: number | null;
  heading: number | null;
  capacityUsedPct: number;
  currentJobRef: string | null;
  phone: string;
  rating: number;
  emergency: boolean;
  lastSeenAt: string | null;
  locationUpdatedAt: string | null;
}

export interface DashboardData {
  depot: Depot;
  drivers: Driver[];
  deliveries: Delivery[];
}

export interface RegistryVehicle {
  id: string;
  rego: string;
  type: VehicleType;
  model: string | null;
  capacityKg: number | null;
  passengerCapacity: number | null;
  wheelchairAccessible: boolean;
  fuelLevelPct: number;
  status: VehicleOperationalStatus;
  driverId: string | null;
}

export interface RegistryDriver {
  id: string;
  name: string;
  initials: string;
  phone: string | null;
  rating: number;
  status: DriverStatus;
  locationLabel: string | null;
  lat: number | null;
  lng: number | null;
  heading: number | null;
  depotId: string | null;
  vehicleId: string | null;
}

export interface RegistryDepot {
  id: string;
  name: string;
  lat: number;
  lng: number;
}

export interface FleetRegistryData {
  drivers: RegistryDriver[];
  vehicles: RegistryVehicle[];
  depots: RegistryDepot[];
}

export interface StatusHistoryEntry {
  id: string;
  deliveryReference: string;
  status: DeliveryStatus;
  note: string | null;
  changedAt: string;
}

export type EventSeverity = "info" | "warning" | "critical";

export interface SystemEvent {
  id: string;
  eventType: string;
  severity: EventSeverity;
  message: string;
  driverName: string | null;
  deliveryReference: string | null;
  createdAt: string;
}

// ── Driver PWA ──────────────────────────────────────────────────────────

export interface DriverProfile {
  id: string;
  name: string;
  initials: string;
  phone: string | null;
  status: DriverStatus;
  lat: number | null;
  lng: number | null;
  heading: number | null;
  speed: number | null;
  lastSeenAt: string | null;
  locationUpdatedAt: string | null;
  vehicleModel: string | null;
  vehicleRego: string | null;
  emergency: boolean;
}

export interface DriverJob {
  id: string;
  reference: string;
  status: DeliveryStatus;
  customer: string;
  callerPhone: string | null;
  pickupAddress: string;
  pickupSuburb: string;
  pickupLat: number;
  pickupLng: number;
  destination: string;
  suburb: string;
  lat: number;
  lng: number;
  passengerCount: number;
  specialInstructions: string | null;
  distanceKm: number;
  distanceToPickupKm: number | null;
}

export interface DriverOffer {
  id: string;
  deliveryId: string;
  distanceKm: number | null;
  job: DriverJob;
}
