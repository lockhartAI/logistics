import { redirect } from "next/navigation";
import { AlertTriangle } from "lucide-react";
import { HarbourTaxiLogo } from "@/components/driver/HarbourTaxiLogo";
import { DriverConsole } from "@/components/driver/DriverConsole";
import { createClient } from "@/lib/supabase/server";
import { getDriverActiveJob, getDriverProfile, getPendingOfferForDriver } from "@/lib/driver/data";

export const dynamic = "force-dynamic";

// Phase 3.5: the driver's identity comes entirely from their authenticated
// session now — no more URL-param picker (that was an explicit Phase 3A
// placeholder for "no driver auth yet"). proxy.ts already redirects a
// signed-out visitor to /login and bounces an agent session back to
// /dispatch; this re-checks both authoritatively before rendering anything.
//
// The one exception is a master admin "viewing as" a driver (?impersonate=
// <driverId>) — proxy.ts optimistically lets that request through, and this
// is what authoritatively re-verifies profiles.is_master_admin before
// rendering anything, then renders the same console in a read-only mode.
// The admin's own session/JWT is never modified — see components/AccountSwitcher.tsx
// and app/api/admin/impersonate/*.
export default async function DriverConsolePage({
  searchParams,
}: {
  searchParams: Promise<{ impersonate?: string }>;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, is_master_admin")
    .eq("id", user.id)
    .maybeSingle();

  const { impersonate: impersonateDriverId } = await searchParams;
  const dispatcherPhone = process.env.TWILIO_PHONE_NUMBER ?? null;

  if (profile?.role === "agent" && profile.is_master_admin && impersonateDriverId) {
    const driver = await getDriverProfile(supabase, impersonateDriverId);
    if (!driver) {
      return <NoDriverLinked />;
    }
    const [activeJob, pendingOffer] = await Promise.all([
      getDriverActiveJob(supabase, impersonateDriverId),
      getPendingOfferForDriver(supabase, impersonateDriverId),
    ]);
    return (
      <DriverConsole
        initialDriver={driver}
        initialJob={activeJob}
        initialOffer={pendingOffer}
        dispatcherPhone={dispatcherPhone}
        readOnly
      />
    );
  }

  if (!profile || profile.role !== "driver") {
    redirect("/dispatch");
  }

  const { data: driverRow } = await supabase.from("drivers").select("id").eq("auth_user_id", user.id).maybeSingle();
  if (!driverRow) {
    return <NoDriverLinked />;
  }

  const driver = await getDriverProfile(supabase, driverRow.id);
  if (!driver) {
    return <NoDriverLinked />;
  }

  const [activeJob, pendingOffer] = await Promise.all([
    getDriverActiveJob(supabase, driverRow.id),
    getPendingOfferForDriver(supabase, driverRow.id),
  ]);

  return (
    <DriverConsole
      initialDriver={driver}
      initialJob={activeJob}
      initialOffer={pendingOffer}
      dispatcherPhone={dispatcherPhone}
    />
  );
}

// Edge case: a driver-role account exists but isn't linked to a drivers
// row yet (admin provisioning gap) — a blank/crashing console would be far
// more confusing than telling the driver plainly what's wrong.
function NoDriverLinked() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 driver-safe-top driver-safe-bottom driver-safe-x px-6 text-center">
      <HarbourTaxiLogo size={48} />
      <div className="flex flex-col items-center gap-2">
        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-amber-500/15 text-amber-400">
          <AlertTriangle size={18} />
        </span>
        <h1 className="text-lg font-semibold">Account not linked</h1>
        <p className="max-w-xs text-sm text-white/50">
          Your account doesn&apos;t have a driver profile linked yet. Contact your dispatcher to get set up.
        </p>
      </div>
    </main>
  );
}
