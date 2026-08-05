import { redirect } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { createClient } from "@/lib/supabase/server";

function getInitials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  // Authoritative role check — proxy.ts already redirects a driver session
  // away from these routes optimistically (from the JWT's mirrored role
  // claim), but every protected layout re-verifies against profiles.role
  // itself rather than trusting that claim alone.
  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name, email, role, is_master_admin")
    .eq("id", user.id)
    .maybeSingle();

  if (!profile || profile.role !== "agent") {
    redirect("/driver");
  }

  const operatorEmail = user.email ?? "";
  const operatorName = profile.is_master_admin
    ? "Master Admin"
    : profile.full_name?.trim() || user.email?.split("@")[0] || "Agent";

  // Only the master admin needs the "view as driver" account list — every
  // other agent gets the same RLS-gated read (is_agent() sees all drivers),
  // but the impersonation launcher itself is gated separately server-side
  // in every /api/admin/impersonate/* route, not just hidden client-side.
  let driverAccounts: { id: string; name: string; initials: string; status: string; phone: string | null }[] = [];
  if (profile.is_master_admin) {
    const { data: driverRows } = await supabase
      .from("drivers")
      .select("id, name, initials, status, phone")
      .not("auth_user_id", "is", null)
      .order("name");
    driverAccounts = driverRows ?? [];
  }

  return (
    <AppShell
      operatorName={operatorName}
      operatorEmail={operatorEmail}
      operatorInitials={getInitials(operatorName)}
      isMasterAdmin={profile.is_master_admin === true}
      driverAccounts={driverAccounts}
    >
      {children}
    </AppShell>
  );
}
