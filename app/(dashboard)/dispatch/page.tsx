import { DashboardShell } from "@/components/DashboardShell";
import { getDashboardData } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import type { DashboardData } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function DispatchPage() {
  let data: DashboardData | null = null;
  let errorMessage: string | null = null;

  try {
    const supabase = await createClient();
    data = await getDashboardData(supabase);
  } catch (err) {
    errorMessage = err instanceof Error ? err.message : "Unknown error";
  }

  if (!data) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-app p-6">
        <div className="max-w-md rounded-lg border border-border bg-panel p-6 text-center shadow-sm">
          <p className="text-sm font-semibold text-status-orange">
            Could not load dispatch data
          </p>
          <p className="mt-2 text-sm text-text-secondary">{errorMessage}</p>
          <p className="mt-3 text-xs text-text-muted">
            Run <code className="text-text-secondary">node scripts/migrate.mjs</code> then{" "}
            <code className="text-text-secondary">node scripts/seed.mjs</code>.
          </p>
        </div>
      </div>
    );
  }

  return <DashboardShell {...data} />;
}
