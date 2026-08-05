import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getDriverProfile } from "@/lib/driver/data";
import { DriverProfileView } from "@/components/profile/DriverProfileView";

export const dynamic = "force-dynamic";

export default async function DriverProfilePage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, avatar_url, notify_email, notify_sms")
    .eq("id", user.id)
    .maybeSingle();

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

  return (
    <DriverProfileView
      userId={user.id}
      driverId={driver.id}
      email={user.email ?? ""}
      phone={driver.phone}
      driverName={driver.name}
      driverInitials={driver.initials}
      avatarUrl={profile.avatar_url ?? null}
      vehicleModel={driver.vehicleModel}
      vehicleRego={driver.vehicleRego}
      status={driver.status}
      lastSeenAt={driver.lastSeenAt}
      locationUpdatedAt={driver.locationUpdatedAt}
      notifyEmail={profile.notify_email !== false}
      notifySms={profile.notify_sms === true}
      dispatcherPhone={process.env.TWILIO_PHONE_NUMBER ?? null}
    />
  );
}
