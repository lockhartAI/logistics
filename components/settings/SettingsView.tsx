"use client";

import { useState } from "react";
import { Loader2, CheckCircle2, AlertCircle, KeyRound, Save } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { inputClass, labelClass, primaryButtonClass } from "@/lib/ui-classes";

interface SettingsViewProps {
  email: string;
  fullName: string;
  companyName: string;
  phone: string;
  notifyEmail: boolean;
  notifySms: boolean;
  integrationWebhookUrl: string;
}

function Card({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border border-border bg-panel p-5">
      <h2 className="text-sm font-semibold text-text-primary">{title}</h2>
      {description && <p className="mt-1 text-xs text-text-secondary">{description}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between rounded-md border border-border bg-panel-inset px-3 py-2.5"
    >
      <span className="text-sm text-text-primary">{label}</span>
      <span
        className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${checked ? "bg-accent" : "bg-border-strong"}`}
      >
        <span
          className={`absolute top-0.5 h-4 w-4 rounded-full bg-app transition-transform ${checked ? "translate-x-4.5 left-0.5" : "left-0.5"}`}
        />
      </span>
    </button>
  );
}

export function SettingsView(props: SettingsViewProps) {
  const [fullName, setFullName] = useState(props.fullName);
  const [companyName, setCompanyName] = useState(props.companyName);
  const [phone, setPhone] = useState(props.phone);
  const [notifyEmail, setNotifyEmail] = useState(props.notifyEmail);
  const [notifySms, setNotifySms] = useState(props.notifySms);
  const [webhookUrl, setWebhookUrl] = useState(props.integrationWebhookUrl);

  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMessage, setProfileMessage] = useState<{ type: "ok" | "error"; text: string } | null>(null);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState<{ type: "ok" | "error"; text: string } | null>(null);

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSavingProfile(true);
    setProfileMessage(null);

    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      setProfileMessage({ type: "error", text: "Session expired — please sign in again." });
      setSavingProfile(false);
      return;
    }

    const { error } = await supabase
      .from("profiles")
      .update({
        full_name: fullName,
        company_name: companyName,
        phone,
        notify_email: notifyEmail,
        notify_sms: notifySms,
        integration_webhook_url: webhookUrl || null,
      })
      .eq("id", user.id);

    if (error) {
      setProfileMessage({ type: "error", text: error.message });
    } else {
      setProfileMessage({ type: "ok", text: "Settings saved." });
    }
    setSavingProfile(false);
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setPasswordMessage(null);

    if (!currentPassword) {
      setPasswordMessage({ type: "error", text: "Enter your current password." });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordMessage({ type: "error", text: "New passwords do not match." });
      return;
    }
    if (newPassword.length < 8) {
      setPasswordMessage({ type: "error", text: "New password must be at least 8 characters." });
      return;
    }

    setSavingPassword(true);
    const supabase = createClient();

    const { error: verifyError } = await supabase.auth.signInWithPassword({
      email: props.email,
      password: currentPassword,
    });
    if (verifyError) {
      setPasswordMessage({ type: "error", text: "Current password is incorrect." });
      setSavingPassword(false);
      return;
    }

    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) {
      setPasswordMessage({ type: "error", text: error.message });
    } else {
      setPasswordMessage({ type: "ok", text: "Password updated." });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    }
    setSavingPassword(false);
  }

  return (
    <main className="min-h-0 flex-1 overflow-y-auto scroll-thin bg-app p-3 md:p-4">
      <div className="mx-auto flex max-w-2xl flex-col gap-4">
        <div>
          <h1 className="text-lg font-semibold text-text-primary">System Settings</h1>
          <p className="text-sm text-text-secondary">Account, company, notification and integration settings.</p>
        </div>

        <form onSubmit={handleSaveProfile}>
          <Card title="Account" description="Your operator profile and company details.">
            <div className="space-y-4">
              <div>
                <label className={labelClass}>Email</label>
                <input value={props.email} disabled className={`${inputClass} opacity-60`} />
              </div>
              <div>
                <label className={labelClass}>Full name</label>
                <input value={fullName} onChange={(e) => setFullName(e.target.value)} className={inputClass} />
              </div>
              <div>
                <label className={labelClass}>Company</label>
                <input value={companyName} onChange={(e) => setCompanyName(e.target.value)} className={inputClass} />
              </div>
              <div>
                <label className={labelClass}>Phone</label>
                <input value={phone} onChange={(e) => setPhone(e.target.value)} className={inputClass} />
              </div>
            </div>
          </Card>

          <div className="mt-4">
            <Card title="Notifications">
              <div className="space-y-2.5">
                <Toggle checked={notifyEmail} onChange={setNotifyEmail} label="Email notifications" />
                <Toggle checked={notifySms} onChange={setNotifySms} label="SMS notifications" />
              </div>
            </Card>
          </div>

          <div className="mt-4">
            <Card title="Integrations" description="Send dispatch events to an external webhook.">
              <div>
                <label className={labelClass}>Webhook URL</label>
                <input
                  type="url"
                  value={webhookUrl}
                  onChange={(e) => setWebhookUrl(e.target.value)}
                  className={inputClass}
                  placeholder="https://hooks.example.com/dispatch"
                />
              </div>
            </Card>
          </div>

          <div className="mt-4 flex items-center gap-3">
            <button type="submit" disabled={savingProfile} className={`${primaryButtonClass} w-auto px-4 py-2`}>
              {savingProfile ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
              Save changes
            </button>
            {profileMessage && (
              <span
                className={`flex items-center gap-1.5 text-xs ${
                  profileMessage.type === "ok" ? "text-status-green" : "text-status-red"
                }`}
              >
                {profileMessage.type === "ok" ? <CheckCircle2 size={13} /> : <AlertCircle size={13} />}
                {profileMessage.text}
              </span>
            )}
          </div>
        </form>

        <form onSubmit={handleChangePassword} className="mt-2">
          <Card title="Change password">
            <div className="space-y-4">
              <div>
                <label className={labelClass}>Current password</label>
                <input
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className={inputClass}
                  autoComplete="current-password"
                />
              </div>
              <div>
                <label className={labelClass}>New password</label>
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className={inputClass}
                  autoComplete="new-password"
                  placeholder="At least 8 characters"
                />
              </div>
              <div>
                <label className={labelClass}>Confirm new password</label>
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className={inputClass}
                  autoComplete="new-password"
                />
              </div>
            </div>
          </Card>

          <div className="mt-4 flex items-center gap-3 pb-4">
            <button type="submit" disabled={savingPassword} className={`${primaryButtonClass} w-auto px-4 py-2`}>
              {savingPassword ? <Loader2 size={15} className="animate-spin" /> : <KeyRound size={15} />}
              Update password
            </button>
            {passwordMessage && (
              <span
                className={`flex items-center gap-1.5 text-xs ${
                  passwordMessage.type === "ok" ? "text-status-green" : "text-status-red"
                }`}
              >
                {passwordMessage.type === "ok" ? <CheckCircle2 size={13} /> : <AlertCircle size={13} />}
                {passwordMessage.text}
              </span>
            )}
          </div>
        </form>
      </div>
    </main>
  );
}
