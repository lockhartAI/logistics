import { SystemLogsView } from "@/components/logs/SystemLogsView";
import { getSystemLogs } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function LogsPage() {
  const supabase = await createClient();
  const { history, events } = await getSystemLogs(supabase);
  return <SystemLogsView history={history} events={events} />;
}
