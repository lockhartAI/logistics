"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, Check, LogOut, Loader2, ShieldCheck, Smartphone } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { inputClass, labelClass } from "@/lib/ui-classes";
import { DriverImpersonationPanel } from "./DriverImpersonationPanel";
import type { DriverAccountSummary } from "@/components/AccountSwitcher";

interface AdminProfileViewProps {
  userId: string;
  email: string;
  fullName: string;
  avatarUrl: string | null;
  isMasterAdmin: boolean;
  lastSignInAt: string | null;
  accountCreatedAt: string;
  driverAccounts: DriverAccountSummary[];
}

function formatDate(iso: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
}

function getInitials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function AdminProfileView({
  userId,
  email,
  fullName: initialFullName,
  avatarUrl: initialAvatarUrl,
  isMasterAdmin,
  lastSignInAt,
  accountCreatedAt,
  driverAccounts,
}: AdminProfileViewProps) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [fullName, setFullName] = useState(initialFullName);
  const [avatarUrl, setAvatarUrl] = useState(initialAvatarUrl);
  const [savingName, setSavingName] = useState(false);
  const [nameMessage, setNameMessage] = useState<string | null>(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [changingPassword, setChangingPassword] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState<{ type: "ok" | "error"; text: string } | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [userAgent, setUserAgent] = useState("");

  useEffect(() => {
    // navigator is undefined during SSR, so this can't be a lazy useState
    // initializer without diverging from the server-rendered HTML (see the
    // identical note in hooks/useDriverTelemetry.ts).
    // eslint-disable-next-line react-hooks/set-state-in-effect -- hydration-safety, see note above
    setUserAgent(navigator.userAgent);
  }, []);

  async function handleSaveName(e: React.FormEvent) {
    e.preventDefault();
    setSavingName(true);
    setNameMessage(null);
    const supabase = createClient();
    const { error } = await supabase.from("profiles").update({ full_name: fullName }).eq("id", userId);
    setSavingName(false);
    setNameMessage(error ? error.message : "Saved.");
  }

  async function handleAvatarChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingAvatar(true);
    setAvatarError(null);
    const supabase = createClient();
    const ext = file.name.split(".").pop() || "png";
    const path = `${userId}/avatar.${ext}`;

    const { error: uploadError } = await supabase.storage.from("avatars").upload(path, file, { upsert: true });
    if (uploadError) {
      setAvatarError(uploadError.message);
      setUploadingAvatar(false);
      return;
    }
    const { data: publicUrlData } = supabase.storage.from("avatars").getPublicUrl(path);
    const url = `${publicUrlData.publicUrl}?v=${Date.now()}`;
    const { error: updateError } = await supabase.from("profiles").update({ avatar_url: url }).eq("id", userId);
    setUploadingAvatar(false);
    if (updateError) {
      setAvatarError(updateError.message);
      return;
    }
    setAvatarUrl(url);
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    if (newPassword.length < 8) {
      setPasswordMessage({ type: "error", text: "Password must be at least 8 characters." });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordMessage({ type: "error", text: "Passwords don't match." });
      return;
    }
    setChangingPassword(true);
    setPasswordMessage(null);
    const supabase = createClient();
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    setChangingPassword(false);
    if (error) {
      setPasswordMessage({ type: "error", text: error.message });
      return;
    }
    setNewPassword("");
    setConfirmPassword("");
    setPasswordMessage({ type: "ok", text: "Password updated." });
    void fetch("/api/profile/log-password-change", { method: "POST" }).catch(() => {});
  }

  async function handleSignOut() {
    setSigningOut(true);
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  return (
    <main className="min-h-0 flex-1 overflow-y-auto scroll-thin bg-app p-3 md:p-4">
      <div className="mx-auto flex max-w-3xl flex-col gap-4">
        <div>
          <h1 className="text-lg font-semibold text-text-primary">Profile</h1>
          <p className="text-sm text-text-secondary">Your account, security and session details.</p>
        </div>

        <section className="flex flex-col gap-4 rounded-lg border border-border bg-panel p-4 sm:flex-row sm:items-center">
          <div className="relative h-16 w-16 shrink-0">
            {avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- user-uploaded Supabase Storage URL, not a static/optimizable local asset
              <img src={avatarUrl} alt="" className="h-16 w-16 rounded-full object-cover" />
            ) : (
              <div className="flex h-16 w-16 items-center justify-center rounded-full bg-accent-soft text-lg font-semibold text-accent">
                {getInitials(fullName || email)}
              </div>
            )}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploadingAvatar}
              aria-label="Change profile picture"
              className="absolute -bottom-1 -right-1 flex h-7 w-7 items-center justify-center rounded-full border border-border bg-panel-elevated text-text-secondary shadow-sm hover:text-text-primary disabled:opacity-60"
            >
              {uploadingAvatar ? <Loader2 size={13} className="animate-spin" /> : <Camera size={13} />}
            </button>
            <input ref={fileInputRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={handleAvatarChange} />
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <p className="truncate text-base font-semibold text-text-primary">{fullName || "Master Admin"}</p>
              {isMasterAdmin && (
                <span className="flex items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 text-[10px] font-semibold text-accent">
                  <ShieldCheck size={10} />
                  Master Admin
                </span>
              )}
            </div>
            <p className="truncate text-sm text-text-secondary">{email}</p>
            <p className="mt-1 flex items-center gap-1.5 text-xs text-status-green">
              <span className="h-1.5 w-1.5 rounded-full bg-status-green" />
              Online
            </p>
          </div>

          <button
            type="button"
            onClick={handleSignOut}
            disabled={signingOut}
            className="flex shrink-0 items-center justify-center gap-2 rounded-md border border-border px-3 py-2 text-sm font-medium text-status-red transition-colors hover:bg-status-red-soft disabled:opacity-60"
          >
            <LogOut size={14} />
            {signingOut ? "Signing out…" : "Sign out"}
          </button>
        </section>
        {avatarError && <p className="text-xs text-status-red">{avatarError}</p>}

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <form onSubmit={handleSaveName} className="flex flex-col gap-3 rounded-lg border border-border bg-panel p-4">
            <h2 className="text-sm font-semibold text-text-primary">Display name</h2>
            <div>
              <label className={labelClass} htmlFor="fullName">Full name</label>
              <input id="fullName" value={fullName} onChange={(e) => setFullName(e.target.value)} className={inputClass} />
            </div>
            <div className="flex items-center gap-2">
              <button
                type="submit"
                disabled={savingName}
                className="flex items-center gap-1.5 rounded-md bg-accent px-3 py-1.5 text-xs font-semibold text-on-accent transition-colors hover:bg-accent-hover disabled:opacity-60"
              >
                {savingName ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />}
                Save
              </button>
              {nameMessage && <span className="text-xs text-text-muted">{nameMessage}</span>}
            </div>
          </form>

          <form onSubmit={handleChangePassword} className="flex flex-col gap-3 rounded-lg border border-border bg-panel p-4">
            <h2 className="text-sm font-semibold text-text-primary">Change password</h2>
            <div>
              <label className={labelClass} htmlFor="newPassword">New password</label>
              <input
                id="newPassword"
                type="password"
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="confirmPassword">Confirm password</label>
              <input
                id="confirmPassword"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className={inputClass}
              />
            </div>
            <div className="flex items-center gap-2">
              <button
                type="submit"
                disabled={changingPassword}
                className="flex items-center gap-1.5 rounded-md bg-accent px-3 py-1.5 text-xs font-semibold text-on-accent transition-colors hover:bg-accent-hover disabled:opacity-60"
              >
                {changingPassword ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />}
                Update password
              </button>
              {passwordMessage && (
                <span className={`text-xs ${passwordMessage.type === "ok" ? "text-status-green" : "text-status-red"}`}>
                  {passwordMessage.text}
                </span>
              )}
            </div>
          </form>
        </div>

        <section className="rounded-lg border border-border bg-panel p-4">
          <h2 className="text-sm font-semibold text-text-primary">Security &amp; session</h2>
          <dl className="mt-3 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs text-text-muted">Role</dt>
              <dd className="text-text-primary">{isMasterAdmin ? "Master Admin" : "Agent"}</dd>
            </div>
            <div>
              <dt className="text-xs text-text-muted">Account created</dt>
              <dd className="text-text-primary">{formatDate(accountCreatedAt)}</dd>
            </div>
            <div>
              <dt className="text-xs text-text-muted">Last login</dt>
              <dd className="text-text-primary">{formatDate(lastSignInAt)}</dd>
            </div>
            <div>
              <dt className="text-xs text-text-muted">Current session</dt>
              <dd className="flex items-center gap-1.5 text-text-primary">
                <Smartphone size={13} className="shrink-0 text-text-muted" />
                <span className="truncate">{userAgent || "This device"}</span>
              </dd>
            </div>
          </dl>
        </section>

        <DriverImpersonationPanel driverAccounts={driverAccounts} />
      </div>
    </main>
  );
}
