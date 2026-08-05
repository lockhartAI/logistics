"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Eye, ArrowLeftCircle, AlertOctagon } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useDriverTelemetry } from "@/hooks/useDriverTelemetry";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { respondToOffer, setDriverStatus, updateJobStatus } from "@/lib/driver/api";
import { mapDeliveryRowToJob } from "@/lib/driver/mappers";
import { DriverShell } from "./DriverShell";
import { DriverMap } from "./DriverMap";
import { BottomSheet } from "./BottomSheet";
import { StatusBar } from "./StatusBar";
import { JobCard, type CompletingState } from "./JobCard";
import { IncomingJobAlert } from "./IncomingJobAlert";
import { OfflineBanner } from "./OfflineBanner";
import type { DriverJob, DriverOffer, DriverProfile } from "@/lib/types";

interface DriverConsoleProps {
  initialDriver: DriverProfile;
  initialJob: DriverJob | null;
  initialOffer: DriverOffer | null;
  /** The company's dispatch line, read server-side from TWILIO_PHONE_NUMBER
   * (see app/driver/page.tsx) and passed down as a plain prop rather than a
   * NEXT_PUBLIC_ env var — it's not secret, but it's a runtime value, not
   * something that belongs baked into the client bundle at build time. */
  dispatcherPhone?: string | null;
  /** Master admin "viewing as" this driver — see app/driver/page.tsx. No
   * writes of any kind happen in this mode: no telemetry, no status
   * changes, no job actions, no offer responses. The admin's own Supabase
   * session is untouched; only navigation differs (see handleReturnToAdmin). */
  readOnly?: boolean;
}

export function DriverConsole({
  initialDriver,
  initialJob,
  initialOffer,
  dispatcherPhone = null,
  readOnly = false,
}: DriverConsoleProps) {
  const router = useRouter();
  const [driver, setDriver] = useState(initialDriver);
  const [job, setJob] = useState(initialJob);
  const [offer, setOffer] = useState(initialOffer);
  const [arrived, setArrived] = useState(false);
  const [statusBusy, setStatusBusy] = useState(false);
  const [jobActionBusy, setJobActionBusy] = useState(false);
  const [offerBusy, setOfferBusy] = useState<"accept" | "reject" | null>(null);
  const [completingState, setCompletingState] = useState<CompletingState>("idle");
  const [queuedNote, setQueuedNote] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [returningToAdmin, setReturningToAdmin] = useState(false);
  const [sosSending, setSosSending] = useState(false);

  const handleSos = useCallback(async () => {
    if (readOnly || driver.emergency || sosSending) return;
    setSosSending(true);
    try {
      const res = await fetch("/api/driver/emergency", { method: "POST" });
      if (res.ok) {
        setDriver((d) => ({ ...d, emergency: true }));
        setBanner("Emergency alert sent — dispatch has been notified.");
      } else {
        setBanner("Couldn't send the alert — call dispatch directly if this is urgent.");
      }
    } catch {
      setBanner("Couldn't send the alert — call dispatch directly if this is urgent.");
    } finally {
      setSosSending(false);
    }
  }, [readOnly, driver.emergency, sosSending]);

  const handleReturnToAdmin = useCallback(async () => {
    setReturningToAdmin(true);
    try {
      await fetch("/api/admin/impersonate/end", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ driverId: driver.id }),
      });
    } catch {
      // Logging the end of the view session is best-effort — never block
      // the admin from leaving view-only mode over a failed audit write.
    }
    router.push("/dispatch");
    router.refresh();
  }, [driver.id, router]);

  const trackingActive = !readOnly && driver.status !== "offline";
  const telemetry = useDriverTelemetry(driver.id, trackingActive);
  const { online, queueSize } = useOnlineStatus();

  const jobRef = useRef(job);
  const offerRef = useRef(offer);
  useEffect(() => {
    jobRef.current = job;
  }, [job]);
  useEffect(() => {
    offerRef.current = offer;
  }, [offer]);

  // Realtime: job offers and driver/job status changes are created
  // server-side (by the Twilio dispatch flow or another driver's action),
  // not by this browser session, so they only reach this console via
  // Supabase Realtime — not local state alone.
  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel(`driver-${driver.id}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "drivers", filter: `id=eq.${driver.id}` }, (payload) => {
        const row = payload.new as Record<string, unknown>;
        setDriver((prev) => ({
          ...prev,
          status: row.status as DriverProfile["status"],
          lat: row.lat !== null ? Number(row.lat) : null,
          lng: row.lng !== null ? Number(row.lng) : null,
        }));
      })
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "deliveries", filter: `driver_id=eq.${driver.id}` },
        (payload) => {
          const row = payload.new as Record<string, unknown>;
          const status = row.status as DriverJob["status"];
          if (status === "completed" || status === "cancelled") {
            if (jobRef.current?.id === row.id) {
              setJob(null);
              setArrived(false);
              setCompletingState("idle");
            }
            return;
          }
          if (["assigned", "en-route", "collected"].includes(status)) {
            setJob((prev) => {
              if (prev && prev.id === row.id) {
                return { ...prev, status };
              }
              // Newly assigned while the console was already open (e.g. the
              // driver accepted by phone) — fetch full job details.
              void supabase
                .from("deliveries")
                .select("*")
                .eq("id", row.id as string)
                .single()
                .then(({ data }) => {
                  if (data) setJob(mapDeliveryRowToJob(data));
                });
              return prev;
            });
          }
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "booking_driver_offers", filter: `driver_id=eq.${driver.id}` },
        (payload) => {
          const row = payload.new as Record<string, unknown>;
          if (row.status === "calling") {
            void supabase
              .from("deliveries")
              .select("*")
              .eq("id", row.delivery_id as string)
              .single()
              .then(({ data }) => {
                if (data) {
                  setOffer({
                    id: row.id as string,
                    deliveryId: row.delivery_id as string,
                    distanceKm: row.distance_km !== null ? Number(row.distance_km) : null,
                    job: mapDeliveryRowToJob(data),
                  });
                }
              });
          } else if (offerRef.current?.id === row.id) {
            setOffer(null);
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [driver.id]);

  const handleToggleOnline = useCallback(async () => {
    if (readOnly || driver.status === "on-job") return;
    const next = driver.status === "available" ? "offline" : "available";
    setStatusBusy(true);
    setBanner(null);
    const prevStatus = driver.status;
    setDriver((d) => ({ ...d, status: next }));
    const result = await setDriverStatus(driver.id, next);
    setStatusBusy(false);
    if (!result.ok && !result.queued) {
      setDriver((d) => ({ ...d, status: prevStatus }));
      setBanner(result.error === "network" ? "Couldn't reach the server — check your connection." : result.error ?? "Couldn't update status.");
    } else if (result.queued) {
      setBanner(`Going ${next} — will confirm once you're back online.`);
    }
  }, [driver.id, driver.status, readOnly]);

  const handleOfferResponse = useCallback(
    async (response: "accept" | "reject") => {
      if (readOnly || !offer) return;
      setOfferBusy(response);
      const result = await respondToOffer(offer.id, offer.deliveryId, driver.id, response);
      setOfferBusy(null);

      if (response === "accept" && result.ok) {
        setJob({ ...offer.job, status: "assigned" });
        setDriver((d) => ({ ...d, status: "on-job" }));
        setOffer(null);
        setArrived(false);
      } else if (!result.ok && result.error && result.error !== "network") {
        setBanner(result.error);
        setOffer(null);
      } else {
        setOffer(null);
      }
    },
    [offer, driver.id, readOnly]
  );

  const runJobAction = useCallback(
    async (action: "en-route" | "arrived" | "collected" | "completed") => {
      if (readOnly || !job) return;
      setJobActionBusy(true);
      setQueuedNote(null);
      if (action === "completed") setCompletingState("pending");

      const result = await updateJobStatus(job.id, driver.id, action);
      setJobActionBusy(false);

      if (action === "arrived") {
        if (result.ok || result.queued) setArrived(true);
        if (result.queued) setQueuedNote("Arrival noted");
        return;
      }

      if (action === "completed") {
        if (result.ok) {
          setCompletingState("idle");
          setJob(null);
          setArrived(false);
          setDriver((d) => ({ ...d, status: "available" }));
        } else {
          // Never optimistically show "completed" — surface a retry state.
          setCompletingState("error");
        }
        return;
      }

      // en-route / collected
      if (result.ok) {
        setJob((prev) => (prev ? { ...prev, status: action } : prev));
      } else if (result.queued) {
        setJob((prev) => (prev ? { ...prev, status: action } : prev));
        setQueuedNote(action === "en-route" ? "En route noted" : "Pickup noted");
      } else {
        setBanner(result.error ?? "Couldn't update the trip.");
      }
    },
    [job, driver.id, readOnly]
  );

  const jobCard = job ? (
    <JobCard
      job={job}
      arrived={arrived}
      busy={jobActionBusy || readOnly}
      completingState={completingState}
      queuedNote={queuedNote}
      onNavigate={() => runJobAction("en-route")}
      onArrived={() => runJobAction("arrived")}
      onCollected={() => runJobAction("collected")}
      onComplete={() => runJobAction("completed")}
    />
  ) : null;

  const emptyState = (
    <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 py-10 text-center text-white/40">
      <p className="text-sm">
        {driver.status === "offline" ? "You're offline — go online to receive jobs." : "Waiting for your next job…"}
      </p>
    </div>
  );

  return (
    <DriverShell
      driverName={driver.name}
      driverInitials={driver.initials}
      vehicleModel={driver.vehicleModel}
      vehicleRego={driver.vehicleRego}
      status={driver.status}
      online={online}
      statusBusy={statusBusy || readOnly}
      onToggleOnline={handleToggleOnline}
      dispatcherPhone={dispatcherPhone}
      readOnly={readOnly}
      onReturnToAdmin={handleReturnToAdmin}
    >
      <div className={`relative flex flex-1 flex-col ${readOnly ? "pointer-events-none select-none" : ""}`} aria-disabled={readOnly}>
        {readOnly && (
          <div className="relative z-30 flex items-center justify-between gap-2 bg-accent px-4 py-2 text-xs font-semibold text-on-accent driver-safe-top pointer-events-auto">
            <span className="flex items-center gap-1.5">
              <Eye size={13} />
              Viewing as {driver.name} — Return to Master Admin
            </span>
            <button
              type="button"
              onClick={handleReturnToAdmin}
              disabled={returningToAdmin}
              className="flex shrink-0 items-center gap-1 rounded-full bg-black/15 px-2.5 py-1 transition-colors hover:bg-black/25 disabled:opacity-60"
            >
              <ArrowLeftCircle size={12} />
              {returningToAdmin ? "Returning…" : "Return"}
            </button>
          </div>
        )}
        {!online && <OfflineBanner queueSize={queueSize} />}

        {/* Compact mobile-only header — desktop identity lives in the sidebar. */}
        <header className="relative z-20 flex items-center justify-between gap-2 px-4 pt-3 driver-safe-top md:hidden">
          <div className="min-w-0">
            <p className="truncate text-base font-semibold leading-tight">{driver.name}</p>
            {driver.vehicleRego && <p className="text-xs leading-tight text-white/40">{driver.vehicleRego}</p>}
          </div>
          {!readOnly && (
            <button
              type="button"
              onClick={handleSos}
              disabled={driver.emergency || sosSending}
              aria-label={driver.emergency ? "SOS alert active" : "Send emergency SOS alert"}
              title={driver.emergency ? "SOS alert active — dispatch notified" : "Send emergency SOS alert"}
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full border transition-colors disabled:cursor-default ${
                driver.emergency
                  ? "driver-pulse-red border-red-400/50 bg-red-500/20 text-red-400"
                  : "border-white/10 bg-white/5 text-white/50 hover:border-red-400/40 hover:text-red-400"
              }`}
            >
              <AlertOctagon size={16} />
            </button>
          )}
        </header>

        {(telemetry.error || banner) && trackingActive && (
          <div className="relative z-20 mx-4 mt-2 flex flex-col gap-1.5 md:absolute md:left-4 md:right-auto md:top-4 md:mx-0 md:mt-0 md:w-80">
            {telemetry.error && <p className="rounded-xl bg-amber-500/90 px-3 py-2 text-xs text-black">{telemetry.error}</p>}
            {banner && <p className="rounded-xl bg-black/80 px-3 py-2 text-xs text-white/80">{banner}</p>}
          </div>
        )}

        <StatusBar telemetry={telemetry} online={online} trackingWanted={trackingActive} />

        <div className="relative flex-1 min-h-0">
          <DriverMap driver={driver} job={job} offer={offer} arrived={arrived} className="absolute inset-0" />

          {/* Desktop: job/empty panel floats over the map instead of taking a layout column. */}
          <div className="pointer-events-auto absolute bottom-4 right-4 top-4 hidden w-[380px] overflow-y-auto rounded-3xl border border-white/10 bg-[#0a0a0a]/95 p-5 shadow-2xl backdrop-blur md:block">
            {job ? jobCard : emptyState}
          </div>

          {/* Mobile: draggable bottom sheet over the full-bleed map. */}
          <div className="pointer-events-auto md:hidden">
            <BottomSheet
              summary={
                job ? (
                  <p className="truncate text-sm text-white/70">
                    <span className="font-medium text-white">{job.customer}</span> · {job.destination}
                  </p>
                ) : (
                  <p className="text-sm text-white/40">
                    {driver.status === "offline" ? "Offline" : "Waiting for your next job…"}
                  </p>
                )
              }
            >
              {job ? jobCard : emptyState}
            </BottomSheet>
          </div>
        </div>
      </div>

      {!readOnly && offer && (
        <IncomingJobAlert offer={offer} busy={offerBusy} onAccept={() => handleOfferResponse("accept")} onReject={() => handleOfferResponse("reject")} />
      )}
    </DriverShell>
  );
}
