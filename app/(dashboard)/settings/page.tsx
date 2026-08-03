import { redirect } from "next/navigation";
import { SettingsView } from "@/components/settings/SettingsView";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name, company_name, phone, notify_email, notify_sms, integration_webhook_url")
    .eq("id", user.id)
    .single();

  return (
    <SettingsView
      email={user.email ?? ""}
      fullName={profile?.full_name ?? ""}
      companyName={profile?.company_name ?? ""}
      phone={profile?.phone ?? ""}
      notifyEmail={profile?.notify_email ?? true}
      notifySms={profile?.notify_sms ?? false}
      integrationWebhookUrl={profile?.integration_webhook_url ?? ""}
    />
  );
}
