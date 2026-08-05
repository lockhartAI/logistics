"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Pencil, Loader2, AlertCircle, CheckCircle2, Car as TruckIcon, Users, Accessibility } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { driverStatusMeta, vehicleStatusMeta, vehicleTypeLabel } from "@/lib/status";
import { Modal } from "@/components/ui/Modal";
import { CallButton } from "@/components/softphone/CallButton";
import { inputClass, selectClass, labelClass, primaryButtonClass, secondaryButtonClass } from "@/lib/ui-classes";
import type {
  DriverStatus,
  FleetRegistryData,
  RegistryDepot,
  RegistryDriver,
  RegistryVehicle,
  VehicleOperationalStatus,
  VehicleType,
} from "@/lib/types";

const driverStatusOptions: DriverStatus[] = ["available", "on-job", "on-break", "offline"];
const vehicleTypeOptions: VehicleType[] = ["sedan", "suv", "wagon", "maxi-van", "wheelchair-accessible"];
const vehicleStatusOptions: VehicleOperationalStatus[] = ["available", "active", "maintenance", "offline"];

function initialsFromName(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function FleetRegistryView({ drivers: initialDrivers, vehicles: initialVehicles, depots }: FleetRegistryData) {
  const router = useRouter();
  const [tab, setTab] = useState<"drivers" | "vehicles">("drivers");
  const [drivers, setDrivers] = useState(initialDrivers);
  const [vehicles, setVehicles] = useState(initialVehicles);

  const [driverModal, setDriverModal] = useState<null | { mode: "add" } | { mode: "edit"; driver: RegistryDriver }>(null);
  const [vehicleModal, setVehicleModal] = useState<null | { mode: "add" } | { mode: "edit"; vehicle: RegistryVehicle }>(null);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  function flashSuccess(message: string) {
    setSuccessMessage(message);
    setTimeout(() => setSuccessMessage((current) => (current === message ? null : current)), 4000);
  }

  async function handleDriverStatusChange(driverId: string, status: DriverStatus) {
    setBusyId(driverId);
    setError(null);
    const supabase = createClient();
    const { error } = await supabase.from("drivers").update({ status }).eq("id", driverId);
    if (error) {
      setError(error.message);
    } else {
      const driver = drivers.find((d) => d.id === driverId);
      await supabase.from("system_events").insert({
        event_type: "driver_status_change",
        severity: "info",
        message: `${driver?.name ?? "A driver"} status changed to ${driverStatusMeta[status].label}`,
        driver_id: driverId,
      });
      setDrivers((prev) => prev.map((d) => (d.id === driverId ? { ...d, status } : d)));
      router.refresh();
    }
    setBusyId(null);
  }

  async function handleVehicleReassign(vehicleId: string, driverId: string) {
    setBusyId(vehicleId);
    setError(null);
    const supabase = createClient();
    const { error } = await supabase
      .from("vehicles")
      .update({ driver_id: driverId === "" ? null : driverId })
      .eq("id", vehicleId);
    if (error) {
      setError(error.message);
    } else {
      setVehicles((prev) =>
        prev.map((v) => (v.id === vehicleId ? { ...v, driverId: driverId === "" ? null : driverId } : v))
      );
      router.refresh();
    }
    setBusyId(null);
  }

  return (
    <main className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden bg-app p-3 md:p-4">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-text-primary">Fleet Registry</h1>
          <p className="text-sm text-text-secondary">Manage drivers and vehicles.</p>
        </div>
        <button
          type="button"
          onClick={() => (tab === "drivers" ? setDriverModal({ mode: "add" }) : setVehicleModal({ mode: "add" }))}
          className={`${primaryButtonClass} w-auto shrink-0 px-3.5 py-2`}
        >
          <Plus size={15} />
          {tab === "drivers" ? "Add Driver" : "Add Vehicle"}
        </button>
      </div>

      {error && (
        <div className="flex shrink-0 items-center gap-1.5 rounded-md border border-status-red/30 bg-status-red-soft px-3 py-2 text-xs text-status-red">
          <AlertCircle size={13} />
          {error}
        </div>
      )}

      {successMessage && (
        <div className="flex shrink-0 items-center gap-1.5 rounded-md border border-status-green/30 bg-status-green-soft px-3 py-2 text-xs text-status-green">
          <CheckCircle2 size={13} />
          {successMessage}
        </div>
      )}

      <div className="flex shrink-0 gap-1">
        <button
          type="button"
          onClick={() => setTab("drivers")}
          className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
            tab === "drivers" ? "bg-accent-soft text-accent" : "border border-border text-text-secondary hover:bg-panel-elevated hover:text-text-primary"
          }`}
        >
          <Users size={13} /> Drivers <span className="opacity-70">{drivers.length}</span>
        </button>
        <button
          type="button"
          onClick={() => setTab("vehicles")}
          className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
            tab === "vehicles" ? "bg-accent-soft text-accent" : "border border-border text-text-secondary hover:bg-panel-elevated hover:text-text-primary"
          }`}
        >
          <TruckIcon size={13} /> Vehicles <span className="opacity-70">{vehicles.length}</span>
        </button>
      </div>

      <div className="min-h-0 min-w-0 flex-1 overflow-auto scroll-thin rounded-lg border border-border bg-panel shadow-sm">
        {tab === "drivers" ? (
          <table className="w-full min-w-[760px] border-collapse text-left text-sm">
            <thead className="sticky top-0 z-10 bg-panel-elevated text-xs text-text-muted">
              <tr>
                <th className="px-4 py-2.5 font-medium">Name</th>
                <th className="px-4 py-2.5 font-medium">Phone</th>
                <th className="px-4 py-2.5 font-medium">Vehicle</th>
                <th className="px-4 py-2.5 font-medium">Location</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
                <th className="px-4 py-2.5 font-medium" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {drivers.map((driver) => {
                const vehicle = vehicles.find((v) => v.id === driver.vehicleId);
                return (
                  <tr key={driver.id} className="hover:bg-panel-inset">
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2.5">
                        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-panel-elevated text-[11px] font-semibold text-text-primary">
                          {driver.initials}
                        </div>
                        <span className="text-text-primary">{driver.name}</span>
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-text-secondary">
                      <div className="flex items-center gap-1.5">
                        <span>{driver.phone ?? "—"}</span>
                        <CallButton phoneNumber={driver.phone} label={driver.name} />
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-text-secondary">
                      {vehicle ? `${vehicleTypeLabel[vehicle.type]} · ${vehicle.rego}` : "—"}
                    </td>
                    <td className="px-4 py-2.5 text-text-secondary">{driver.locationLabel ?? "—"}</td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2">
                        <select
                          className={selectClass}
                          value={driver.status}
                          disabled={busyId === driver.id}
                          onChange={(e) => handleDriverStatusChange(driver.id, e.target.value as DriverStatus)}
                        >
                          {driverStatusOptions.map((s) => (
                            <option key={s} value={s}>
                              {driverStatusMeta[s].label}
                            </option>
                          ))}
                        </select>
                        {busyId === driver.id && <Loader2 size={14} className="animate-spin text-text-muted" />}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => setDriverModal({ mode: "edit", driver })}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-md text-text-secondary hover:bg-panel-elevated hover:text-text-primary"
                        aria-label={`Edit ${driver.name}`}
                      >
                        <Pencil size={14} />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <table className="w-full min-w-[820px] border-collapse text-left text-sm">
            <thead className="sticky top-0 z-10 bg-panel-elevated text-xs text-text-muted">
              <tr>
                <th className="px-4 py-2.5 font-medium">Rego</th>
                <th className="px-4 py-2.5 font-medium">Type &amp; Model</th>
                <th className="px-4 py-2.5 font-medium">Passengers</th>
                <th className="px-4 py-2.5 font-medium">Fuel / Battery</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
                <th className="px-4 py-2.5 font-medium">Driver</th>
                <th className="px-4 py-2.5 font-medium" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {vehicles.map((vehicle) => (
                <tr key={vehicle.id} className="hover:bg-panel-inset">
                  <td className="px-4 py-2.5 font-mono text-xs text-text-primary">{vehicle.rego}</td>
                  <td className="px-4 py-2.5 text-text-secondary">
                    <span className="text-text-primary">{vehicleTypeLabel[vehicle.type]}</span>
                    {vehicle.model && <span className="block text-xs text-text-muted">{vehicle.model}</span>}
                  </td>
                  <td className="px-4 py-2.5 text-text-secondary">
                    {vehicle.passengerCapacity ?? "—"}
                    {vehicle.wheelchairAccessible && (
                      <Accessibility
                        size={13}
                        className="ml-1.5 inline-block text-status-blue"
                        aria-label="Wheelchair accessible"
                      />
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-text-secondary tabular-nums">{vehicle.fuelLevelPct}%</td>
                  <td className="px-4 py-2.5">
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-medium ${vehicleStatusMeta[vehicle.status].color} ${vehicleStatusMeta[vehicle.status].bg}`}
                    >
                      {vehicleStatusMeta[vehicle.status].label}
                    </span>
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="flex items-center gap-2">
                      <select
                        className={selectClass}
                        value={vehicle.driverId ?? ""}
                        disabled={busyId === vehicle.id}
                        onChange={(e) => handleVehicleReassign(vehicle.id, e.target.value)}
                      >
                        <option value="">Unassigned</option>
                        {drivers.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name}
                          </option>
                        ))}
                      </select>
                      {busyId === vehicle.id && <Loader2 size={14} className="animate-spin text-text-muted" />}
                    </div>
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => setVehicleModal({ mode: "edit", vehicle })}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-md text-text-secondary hover:bg-panel-elevated hover:text-text-primary"
                      aria-label={`Edit ${vehicle.rego}`}
                    >
                      <Pencil size={14} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {driverModal && (
        <DriverFormModal
          mode={driverModal.mode}
          driver={driverModal.mode === "edit" ? driverModal.driver : undefined}
          depots={depots}
          onClose={() => setDriverModal(null)}
          onSaved={({ driver, vehicle }, isNew) => {
            setDrivers((prev) =>
              (isNew ? [...prev, driver] : prev.map((d) => (d.id === driver.id ? driver : d))).sort((a, b) =>
                a.name.localeCompare(b.name)
              )
            );
            if (vehicle) {
              setVehicles((prev) => [...prev, vehicle].sort((a, b) => a.rego.localeCompare(b.rego)));
            }
            setDriverModal(null);
            flashSuccess(
              vehicle
                ? `${driver.name} and vehicle ${vehicle.rego} created successfully.`
                : `${driver.name} updated successfully.`
            );
            router.refresh();
          }}
        />
      )}

      {vehicleModal && (
        <VehicleFormModal
          mode={vehicleModal.mode}
          vehicle={vehicleModal.mode === "edit" ? vehicleModal.vehicle : undefined}
          drivers={drivers}
          onClose={() => setVehicleModal(null)}
          onSaved={(vehicle, isNew) => {
            setVehicles((prev) =>
              (isNew ? [...prev, vehicle] : prev.map((v) => (v.id === vehicle.id ? vehicle : v))).sort((a, b) =>
                a.rego.localeCompare(b.rego)
              )
            );
            setVehicleModal(null);
            flashSuccess(isNew ? `Vehicle ${vehicle.rego} created successfully.` : `Vehicle ${vehicle.rego} updated successfully.`);
            router.refresh();
          }}
        />
      )}
    </main>
  );
}

interface DriverSaveResult {
  driver: RegistryDriver;
  vehicle?: RegistryVehicle;
}

function DriverFormModal({
  mode,
  driver,
  depots,
  onClose,
  onSaved,
}: {
  mode: "add" | "edit";
  driver?: RegistryDriver;
  depots: RegistryDepot[];
  onClose: () => void;
  onSaved: (result: DriverSaveResult, isNew: boolean) => void;
}) {
  const defaultDepot = depots.find((d) => d.id === driver?.depotId) ?? depots[0];

  const [name, setName] = useState(driver?.name ?? "");
  const [phone, setPhone] = useState(driver?.phone ?? "");
  const [depotId, setDepotId] = useState(driver?.depotId ?? defaultDepot?.id ?? "");
  const [status, setStatus] = useState<DriverStatus>(driver?.status ?? "available");
  const [lat, setLat] = useState(driver?.lat?.toString() ?? defaultDepot?.lat?.toString() ?? "");
  const [lng, setLng] = useState(driver?.lng?.toString() ?? defaultDepot?.lng?.toString() ?? "");

  // Vehicle fields — only used when adding a new driver.
  const [vehicleType, setVehicleType] = useState<VehicleType>("sedan");
  const [vehicleModel, setVehicleModel] = useState("");
  const [rego, setRego] = useState("");
  const [passengerCapacity, setPassengerCapacity] = useState("4");
  const [wheelchairAccessible, setWheelchairAccessible] = useState(false);
  const [fuelLevelPct, setFuelLevelPct] = useState("100");
  const [vehicleStatus, setVehicleStatus] = useState<VehicleOperationalStatus>("available");

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [regoError, setRegoError] = useState<string | null>(null);
  const submitLockRef = useRef(false);

  function handleDepotChange(nextDepotId: string) {
    setDepotId(nextDepotId);
    // Only auto-fill coordinates for a fresh add — never clobber a value
    // the operator already typed or that came from an existing driver.
    if (mode === "add") {
      const nextDepot = depots.find((d) => d.id === nextDepotId);
      if (nextDepot) {
        setLat(nextDepot.lat.toString());
        setLng(nextDepot.lng.toString());
      }
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    // Belt-and-braces against double submission: the disabled attribute on
    // the button only takes effect after React re-renders, so a fast
    // double-click (or a re-fired submit event) could otherwise start a
    // second overlapping request before the first one lands.
    if (submitLockRef.current) return;
    submitLockRef.current = true;
    setSaving(true);
    setError(null);
    setRegoError(null);

    try {
      const supabase = createClient();
      const trimmedName = name.trim();
      if (!trimmedName) {
        setError("Full name is required.");
        return;
      }

      const latNum = Number(lat);
      const lngNum = Number(lng);
      if (lat.trim() === "" || Number.isNaN(latNum) || latNum < -90 || latNum > 90) {
        setError("Starting latitude must be a number between -90 and 90.");
        return;
      }
      if (lng.trim() === "" || Number.isNaN(lngNum) || lngNum < -180 || lngNum > 180) {
        setError("Starting longitude must be a number between -180 and 180.");
        return;
      }

      if (mode === "add") {
        const trimmedRego = rego.trim().toUpperCase();
        if (!trimmedRego) {
          setRegoError("Registration plate is required.");
          return;
        }
        if (!passengerCapacity.trim()) {
          setError("Passenger capacity is required.");
          return;
        }

        const { data: existingVehicle, error: lookupError } = await supabase
          .from("vehicles")
          .select("id")
          .eq("rego", trimmedRego)
          .maybeSingle();

        if (lookupError) {
          setError(`Could not verify registration plate: ${lookupError.message}`);
          return;
        }
        if (existingVehicle) {
          setRegoError("This registration plate is already in use.");
          return;
        }

        const depotName = depots.find((d) => d.id === depotId)?.name ?? null;

        const { data: driverData, error: driverError } = await supabase
          .from("drivers")
          .insert({
            name: trimmedName,
            initials: initialsFromName(trimmedName),
            phone: phone.trim() || null,
            depot_id: depotId || null,
            status,
            location_label: depotName,
            lat: latNum,
            lng: lngNum,
          })
          .select()
          .single();

        if (driverError || !driverData) {
          setError(`Could not create driver: ${driverError?.message ?? "unknown error"}`);
          return;
        }

        const capacity = passengerCapacity ? Number(passengerCapacity) : null;
        const fuel = fuelLevelPct ? Number(fuelLevelPct) : 100;

        const { data: vehicleData, error: vehicleError } = await supabase
          .from("vehicles")
          .insert({
            driver_id: driverData.id,
            rego: trimmedRego,
            type: vehicleType,
            model: vehicleModel.trim() || null,
            passenger_capacity: capacity,
            wheelchair_accessible: wheelchairAccessible,
            fuel_level_pct: fuel,
            status: vehicleStatus,
          })
          .select()
          .single();

        if (vehicleError || !vehicleData) {
          // Compensate: don't leave a driver behind with no linked vehicle.
          const { error: rollbackError } = await supabase.from("drivers").delete().eq("id", driverData.id);
          if (rollbackError) {
            setError(
              `Could not create vehicle (${vehicleError?.message ?? "unknown error"}), and the driver record ` +
                `could not be rolled back automatically. Please remove "${trimmedName}" from the Drivers tab manually.`
            );
            return;
          }
          if (vehicleError?.code === "23505") {
            setRegoError("This registration plate is already in use.");
          } else {
            setError(`Could not create vehicle: ${vehicleError?.message ?? "unknown error"}`);
          }
          return;
        }

        onSaved(
          {
            driver: {
              id: driverData.id,
              name: driverData.name,
              initials: driverData.initials,
              phone: driverData.phone,
              rating: Number(driverData.rating),
              status: driverData.status,
              locationLabel: driverData.location_label,
              lat: Number(driverData.lat),
              lng: Number(driverData.lng),
              heading: driverData.heading !== null ? Number(driverData.heading) : null,
              depotId: driverData.depot_id,
              vehicleId: vehicleData.id,
            },
            vehicle: {
              id: vehicleData.id,
              rego: vehicleData.rego,
              type: vehicleData.type,
              model: vehicleData.model,
              capacityKg: null,
              passengerCapacity: vehicleData.passenger_capacity,
              wheelchairAccessible: Boolean(vehicleData.wheelchair_accessible),
              fuelLevelPct: Number(vehicleData.fuel_level_pct),
              status: vehicleData.status,
              driverId: vehicleData.driver_id,
            },
          },
          true
        );
      } else if (driver) {
        const { data, error } = await supabase
          .from("drivers")
          .update({
            name: trimmedName,
            phone: phone.trim() || null,
            depot_id: depotId || null,
            status,
            lat: latNum,
            lng: lngNum,
          })
          .eq("id", driver.id)
          .select()
          .single();

        if (error || !data) {
          setError(`Could not update driver: ${error?.message ?? "unknown error"}`);
          return;
        }

        onSaved(
          {
            driver: {
              ...driver,
              name: data.name,
              phone: data.phone,
              depotId: data.depot_id,
              status: data.status,
              lat: Number(data.lat),
              lng: Number(data.lng),
            },
          },
          false
        );
      }
    } catch (err) {
      // Catches network failures, unexpected exceptions, etc. — without
      // this, an unhandled rejection here would leave the form stuck on
      // "saving" forever with no feedback and nothing written to the DB.
      setError(err instanceof Error ? `Unexpected error: ${err.message}` : "Unexpected error. Please try again.");
    } finally {
      submitLockRef.current = false;
      setSaving(false);
    }
  }

  return (
    <Modal title={mode === "add" ? "Add Driver" : "Edit Driver"} onClose={onClose}>
      <form className="space-y-4" onSubmit={handleSubmit}>
        {error && (
          <div className="rounded-md border border-status-red/30 bg-status-red-soft px-3 py-2 text-xs text-status-red">
            {error}
          </div>
        )}

        <div className="space-y-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-text-muted">Driver</p>

          <div>
            <label className={labelClass}>Full name</label>
            <input required value={name} onChange={(e) => setName(e.target.value)} className={inputClass} placeholder="Jordan Blake" />
          </div>
          <div>
            <label className={labelClass}>Phone number</label>
            <input required value={phone ?? ""} onChange={(e) => setPhone(e.target.value)} className={inputClass} placeholder="0400 000 000" />
          </div>
          <div>
            <label className={labelClass}>Base</label>
            <select required value={depotId} onChange={(e) => handleDepotChange(e.target.value)} className={`${selectClass} w-full`}>
              {depots.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>Starting latitude</label>
              <input
                required
                type="number"
                step="any"
                min="-90"
                max="90"
                value={lat}
                onChange={(e) => setLat(e.target.value)}
                className={inputClass}
                placeholder="-33.8189"
              />
            </div>
            <div>
              <label className={labelClass}>Starting longitude</label>
              <input
                required
                type="number"
                step="any"
                min="-180"
                max="180"
                value={lng}
                onChange={(e) => setLng(e.target.value)}
                className={inputClass}
                placeholder="150.8478"
              />
            </div>
          </div>
          <div>
            <label className={labelClass}>Driver status</label>
            <select value={status} onChange={(e) => setStatus(e.target.value as DriverStatus)} className={`${selectClass} w-full`}>
              {driverStatusOptions.map((s) => (
                <option key={s} value={s}>
                  {driverStatusMeta[s].label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {mode === "add" && (
          <div className="space-y-4 border-t border-border pt-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-text-muted">Linked vehicle</p>

            <div>
              <label className={labelClass}>Vehicle type</label>
              <select
                value={vehicleType}
                onChange={(e) => setVehicleType(e.target.value as VehicleType)}
                className={`${selectClass} w-full`}
              >
                {vehicleTypeOptions.map((t) => (
                  <option key={t} value={t}>
                    {vehicleTypeLabel[t]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Vehicle model</label>
              <input
                value={vehicleModel}
                onChange={(e) => setVehicleModel(e.target.value)}
                className={inputClass}
                placeholder="Ford Transit"
              />
            </div>
            <div>
              <label className={labelClass}>Registration plate</label>
              <input
                required
                value={rego}
                onChange={(e) => {
                  setRego(e.target.value.toUpperCase());
                  setRegoError(null);
                }}
                className={inputClass}
                placeholder="AB-12-CD"
              />
              {regoError && <p className="mt-1 text-xs text-status-red">{regoError}</p>}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelClass}>Passenger capacity</label>
                <input
                  required
                  type="number"
                  min="1"
                  value={passengerCapacity}
                  onChange={(e) => setPassengerCapacity(e.target.value)}
                  className={inputClass}
                  placeholder="4"
                />
              </div>
              <div>
                <label className={labelClass}>Battery / fuel (%)</label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={fuelLevelPct}
                  onChange={(e) => setFuelLevelPct(e.target.value)}
                  className={inputClass}
                />
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs text-text-secondary">
              <input
                type="checkbox"
                checked={wheelchairAccessible}
                onChange={(e) => setWheelchairAccessible(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-border-strong accent-accent"
              />
              Wheelchair accessible
            </label>
            <div>
              <label className={labelClass}>Vehicle status</label>
              <select
                value={vehicleStatus}
                onChange={(e) => setVehicleStatus(e.target.value as VehicleOperationalStatus)}
                className={`${selectClass} w-full`}
              >
                {vehicleStatusOptions.map((s) => (
                  <option key={s} value={s}>
                    {vehicleStatusMeta[s].label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className={secondaryButtonClass}>
            Cancel
          </button>
          <button type="submit" disabled={saving} className={primaryButtonClass}>
            {saving && <Loader2 size={14} className="animate-spin" />}
            {mode === "add" ? "Add driver" : "Save changes"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function VehicleFormModal({
  mode,
  vehicle,
  drivers,
  onClose,
  onSaved,
}: {
  mode: "add" | "edit";
  vehicle?: RegistryVehicle;
  drivers: RegistryDriver[];
  onClose: () => void;
  onSaved: (vehicle: RegistryVehicle, isNew: boolean) => void;
}) {
  const [rego, setRego] = useState(vehicle?.rego ?? "");
  const [type, setType] = useState<VehicleType>(vehicle?.type ?? "sedan");
  const [model, setModel] = useState(vehicle?.model ?? "");
  const [passengerCapacity, setPassengerCapacity] = useState(vehicle?.passengerCapacity?.toString() ?? "4");
  const [wheelchairAccessible, setWheelchairAccessible] = useState(vehicle?.wheelchairAccessible ?? false);
  const [fuelLevelPct, setFuelLevelPct] = useState(vehicle?.fuelLevelPct?.toString() ?? "100");
  const [status, setStatus] = useState<VehicleOperationalStatus>(vehicle?.status ?? "available");
  const [driverId, setDriverId] = useState(vehicle?.driverId ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [regoError, setRegoError] = useState<string | null>(null);
  const submitLockRef = useRef(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitLockRef.current) return;
    submitLockRef.current = true;
    setSaving(true);
    setError(null);
    setRegoError(null);

    try {
      const supabase = createClient();
      const capacity = passengerCapacity ? Number(passengerCapacity) : null;
      const fuel = fuelLevelPct ? Number(fuelLevelPct) : 100;
      const trimmedRego = rego.trim().toUpperCase();
      if (!trimmedRego) {
        setRegoError("Registration plate is required.");
        return;
      }

      if (mode === "add") {
        const { data: existingVehicle, error: lookupError } = await supabase
          .from("vehicles")
          .select("id")
          .eq("rego", trimmedRego)
          .maybeSingle();

        if (lookupError) {
          setError(`Could not verify registration plate: ${lookupError.message}`);
          return;
        }
        if (existingVehicle) {
          setRegoError("This registration plate is already in use.");
          return;
        }

        const { data, error } = await supabase
          .from("vehicles")
          .insert({
            rego: trimmedRego,
            type,
            model: model.trim() || null,
            passenger_capacity: capacity,
            wheelchair_accessible: wheelchairAccessible,
            fuel_level_pct: fuel,
            status,
            driver_id: driverId || null,
          })
          .select()
          .single();

        if (error || !data) {
          if (error?.code === "23505") {
            setRegoError("This registration plate is already in use.");
          } else {
            setError(`Could not create vehicle: ${error?.message ?? "unknown error"}`);
          }
          return;
        }

        onSaved(
          {
            id: data.id,
            rego: data.rego,
            type: data.type,
            model: data.model,
            capacityKg: null,
            passengerCapacity: data.passenger_capacity,
            wheelchairAccessible: Boolean(data.wheelchair_accessible),
            fuelLevelPct: Number(data.fuel_level_pct),
            status: data.status,
            driverId: data.driver_id,
          },
          true
        );
      } else if (vehicle) {
        const { data, error } = await supabase
          .from("vehicles")
          .update({
            rego: trimmedRego,
            type,
            model: model.trim() || null,
            passenger_capacity: capacity,
            wheelchair_accessible: wheelchairAccessible,
            fuel_level_pct: fuel,
            status,
            driver_id: driverId || null,
          })
          .eq("id", vehicle.id)
          .select()
          .single();

        if (error || !data) {
          if (error?.code === "23505") {
            setRegoError("This registration plate is already in use.");
          } else {
            setError(`Could not update vehicle: ${error?.message ?? "unknown error"}`);
          }
          return;
        }

        onSaved(
          {
            id: data.id,
            rego: data.rego,
            type: data.type,
            model: data.model,
            capacityKg: null,
            passengerCapacity: data.passenger_capacity,
            wheelchairAccessible: Boolean(data.wheelchair_accessible),
            fuelLevelPct: Number(data.fuel_level_pct),
            status: data.status,
            driverId: data.driver_id,
          },
          false
        );
      }
    } catch (err) {
      setError(err instanceof Error ? `Unexpected error: ${err.message}` : "Unexpected error. Please try again.");
    } finally {
      submitLockRef.current = false;
      setSaving(false);
    }
  }

  return (
    <Modal title={mode === "add" ? "Add Vehicle" : "Edit Vehicle"} onClose={onClose}>
      <form className="space-y-4" onSubmit={handleSubmit}>
        {error && (
          <div className="rounded-md border border-status-red/30 bg-status-red-soft px-3 py-2 text-xs text-status-red">
            {error}
          </div>
        )}
        <div>
          <label className={labelClass}>Registration</label>
          <input
            required
            value={rego}
            onChange={(e) => {
              setRego(e.target.value.toUpperCase());
              setRegoError(null);
            }}
            className={inputClass}
            placeholder="AB-12-CD"
          />
          {regoError && <p className="mt-1 text-xs text-status-red">{regoError}</p>}
        </div>
        <div>
          <label className={labelClass}>Vehicle type</label>
          <select value={type} onChange={(e) => setType(e.target.value as VehicleType)} className={`${selectClass} w-full`}>
            {vehicleTypeOptions.map((t) => (
              <option key={t} value={t}>
                {vehicleTypeLabel[t]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelClass}>Vehicle model</label>
          <input value={model} onChange={(e) => setModel(e.target.value)} className={inputClass} placeholder="Toyota Camry Hybrid" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={labelClass}>Passenger capacity</label>
            <input
              type="number"
              min="1"
              value={passengerCapacity}
              onChange={(e) => setPassengerCapacity(e.target.value)}
              className={inputClass}
              placeholder="4"
            />
          </div>
          <div>
            <label className={labelClass}>Battery / fuel (%)</label>
            <input
              type="number"
              min="0"
              max="100"
              value={fuelLevelPct}
              onChange={(e) => setFuelLevelPct(e.target.value)}
              className={inputClass}
            />
          </div>
        </div>
        <label className="flex items-center gap-2 text-xs text-text-secondary">
          <input
            type="checkbox"
            checked={wheelchairAccessible}
            onChange={(e) => setWheelchairAccessible(e.target.checked)}
            className="h-3.5 w-3.5 rounded border-border-strong accent-accent"
          />
          Wheelchair accessible
        </label>
        <div>
          <label className={labelClass}>Vehicle status</label>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as VehicleOperationalStatus)}
            className={`${selectClass} w-full`}
          >
            {vehicleStatusOptions.map((s) => (
              <option key={s} value={s}>
                {vehicleStatusMeta[s].label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelClass}>Assigned driver</label>
          <select value={driverId ?? ""} onChange={(e) => setDriverId(e.target.value)} className={`${selectClass} w-full`}>
            <option value="">Unassigned</option>
            {drivers.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className={secondaryButtonClass}>
            Cancel
          </button>
          <button type="submit" disabled={saving} className={primaryButtonClass}>
            {saving && <Loader2 size={14} className="animate-spin" />}
            {mode === "add" ? "Add vehicle" : "Save changes"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
