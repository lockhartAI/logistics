import { FleetRegistryView } from "@/components/fleet-registry/FleetRegistryView";
import { getFleetRegistryData } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function FleetRegistryPage() {
  const supabase = await createClient();
  const data = await getFleetRegistryData(supabase);
  return <FleetRegistryView {...data} />;
}
