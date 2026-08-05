import { redirect } from "next/navigation";
import { AdminProfileView } from "@/components/profile/AdminProfileView";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function AdminProfilePage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name, email, role, is_master_admin, avatar_url")
    .eq("id", user.id)
    .maybeSingle();

  if (!profile || profile.role !== "agent") {
    redirect("/driver");
  }

  const { data: driverRows } = await supabase
    .from("drivers")
    .select("id, name, initials, status, phone")
    .not("auth_user_id", "is", null)
    .order("name");

  return (
    <AdminProfileView
      userId={user.id}
      email={user.email ?? profile.email ?? ""}
      fullName={profile.full_name ?? ""}
      avatarUrl={profile.avatar_url ?? null}
      isMasterAdmin={profile.is_master_admin === true}
      lastSignInAt={user.last_sign_in_at ?? null}
      accountCreatedAt={user.created_at}
      driverAccounts={driverRows ?? []}
    />
  );
}
