import { FleetTrackingView } from "@/components/fleet-tracking/FleetTrackingView";
import { getDashboardData } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function FleetTrackingPage() {
  const supabase = await createClient();
  const data = await getDashboardData(supabase);
  return <FleetTrackingView {...data} />;
}
