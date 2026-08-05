"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut, Eye, ArrowLeftCircle, Phone, AlertOctagon } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useDriverTelemetry } from "@/hooks/useDriverTelemetry";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { respondToOffer, setDriverStatus, updateJobStatus } from "@/lib/driver/api";
import { mapDeliveryRowToJob } from "@/lib/driver/mappers";
import { HarbourTaxiLogo } from "./HarbourTaxiLogo";
import { OnlineToggle } from "./OnlineToggle";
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
  const [menuOpen, setMenuOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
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

  const handleSignOut = useCallback(async () => {
    setSigningOut(true);
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }, [router]);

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

  return (
    <div className="flex flex-1 flex-col">
      {readOnly && (
        <div className="flex items-center justify-between gap-2 bg-accent px-4 py-2 text-xs font-semibold text-on-accent driver-safe-top">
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

      <header className="flex items-center justify-between px-5 pt-4 driver-safe-top">
        <div className="flex items-center gap-2.5">
          <HarbourTaxiLogo size={26} />
          <div>
            <p className="text-sm font-semibold leading-tight">{driver.name}</p>
            {driver.vehicleRego && <p className="text-[11px] leading-tight text-white/40">{driver.vehicleRego}</p>}
          </div>
        </div>
        <div className="flex items-center gap-2">
          {!readOnly && (
            <button
              type="button"
              onClick={handleSos}
              disabled={driver.emergency || sosSending}
              aria-label={driver.emergency ? "SOS alert active" : "Send emergency SOS alert"}
              title={driver.emergency ? "SOS alert active — dispatch notified" : "Send emergency SOS alert"}
              className={`flex h-9 w-9 items-center justify-center rounded-full border transition-colors disabled:cursor-default ${
                driver.emergency
                  ? "driver-pulse-red border-red-400/50 bg-red-500/20 text-red-400"
                  : "border-white/10 bg-white/5 text-white/50 hover:border-red-400/40 hover:text-red-400"
              }`}
            >
              <AlertOctagon size={16} />
            </button>
          )}
          <div className="relative">
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-xs font-semibold"
              aria-label="Account menu"
            >
              {driver.initials}
            </button>

          {menuOpen && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(false)} />
              <div className="absolute right-0 top-full z-50 mt-2 w-48 rounded-xl border border-white/10 bg-black/90 py-1.5 shadow-lg backdrop-blur">
                <div className="border-b border-white/10 px-3 py-2">
                  <p className="truncate text-sm font-medium text-white">{driver.name}</p>
                </div>
                {dispatcherPhone && (
                  <a
                    href={`tel:${dispatcherPhone}`}
                    className="flex w-full items-center gap-2 px-3 py-2 text-sm text-white/80 hover:bg-white/5"
                  >
                    <Phone size={14} />
                    Call dispatcher
                  </a>
                )}
                {readOnly ? (
                  <button
                    type="button"
                    onClick={handleReturnToAdmin}
                    disabled={returningToAdmin}
                    className="flex w-full items-center gap-2 px-3 py-2 text-sm text-accent hover:bg-white/5 disabled:opacity-60"
                  >
                    <ArrowLeftCircle size={14} />
                    {returningToAdmin ? "Returning…" : "Return to Master Admin"}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleSignOut}
                    disabled={signingOut}
                    className="flex w-full items-center gap-2 px-3 py-2 text-sm text-red-400 hover:bg-white/5 disabled:opacity-60"
                  >
                    <LogOut size={14} />
                    {signingOut ? "Signing out…" : "Sign out"}
                  </button>
                )}
              </div>
            </>
          )}
          </div>
        </div>
      </header>

      <StatusBar telemetry={telemetry} online={online} trackingWanted={trackingActive} />

      {telemetry.error && trackingActive && (
        <p className="mx-5 mb-1 rounded-xl bg-amber-500/10 px-3 py-2 text-xs text-amber-300">{telemetry.error}</p>
      )}
      {banner && <p className="mx-5 mb-1 rounded-xl bg-white/5 px-3 py-2 text-xs text-white/70">{banner}</p>}

      <main
        className={`flex flex-1 flex-col gap-4 px-5 py-4 driver-safe-bottom driver-safe-x ${readOnly ? "pointer-events-none select-none opacity-75" : ""}`}
        aria-disabled={readOnly}
      >
        <OnlineToggle status={driver.status} busy={statusBusy || readOnly} onToggle={handleToggleOnline} />

        {job ? (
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
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-3xl border border-dashed border-white/10 px-6 py-12 text-center text-white/40">
            <p className="text-sm">
              {driver.status === "offline" ? "You're offline — go online to receive jobs." : "Waiting for your next job…"}
            </p>
          </div>
        )}
      </main>

      {!readOnly && offer && (
        <IncomingJobAlert offer={offer} busy={offerBusy} onAccept={() => handleOfferResponse("accept")} onReject={() => handleOfferResponse("reject")} />
      )}
    </div>
  );
}
