import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getDriverProfile } from "@/lib/driver/data";
import { JobHistoryView, type JobHistoryEntry } from "@/components/driver/JobHistoryView";

export const dynamic = "force-dynamic";

export default async function DriverHistoryPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (!profile || profile.role !== "driver") {
    redirect("/dispatch");
  }

  const { data: driverRow } = await supabase.from("drivers").select("id").eq("auth_user_id", user.id).maybeSingle();
  if (!driverRow) {
    redirect("/driver");
  }

  const driver = await getDriverProfile(supabase, driverRow.id);
  if (!driver) {
    redirect("/driver");
  }

  // RLS already scopes this to the signed-in driver's own bookings only
  // (public.deliveries "select" policy — driver_id = current_driver_id()).
  const { data: history } = await supabase
    .from("deliveries")
    .select("id, reference, status, customer, pickup_suburb, suburb, updated_at")
    .eq("driver_id", driverRow.id)
    .in("status", ["completed", "cancelled"])
    .order("updated_at", { ascending: false })
    .limit(50);

  const entries: JobHistoryEntry[] = (history ?? []).map((row) => ({
    id: row.id,
    reference: row.reference,
    status: row.status as "completed" | "cancelled",
    customer: row.customer,
    pickupSuburb: row.pickup_suburb,
    suburb: row.suburb,
    updatedAt: row.updated_at,
  }));

  return (
    <JobHistoryView
      driverId={driver.id}
      driverName={driver.name}
      driverInitials={driver.initials}
      vehicleModel={driver.vehicleModel}
      vehicleRego={driver.vehicleRego}
      status={driver.status}
      dispatcherPhone={process.env.TWILIO_PHONE_NUMBER ?? null}
      entries={entries}
    />
  );
}
