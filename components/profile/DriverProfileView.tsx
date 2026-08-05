"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, Check, LogOut, Loader2, MapPin, Mic, Phone, Wifi, WifiOff } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { setDriverStatus } from "@/lib/driver/api";
import { DriverShell } from "@/components/driver/DriverShell";
import type { DriverStatus } from "@/lib/types";

interface DriverProfileViewProps {
  userId: string;
  driverId: string;
  email: string;
  phone: string | null;
  driverName: string;
  driverInitials: string;
  avatarUrl: string | null;
  vehicleModel: string | null;
  vehicleRego: string | null;
  status: DriverStatus;
  lastSeenAt: string | null;
  locationUpdatedAt: string | null;
  notifyEmail: boolean;
  notifySms: boolean;
  dispatcherPhone: string | null;
}

type PermissionState = "granted" | "denied" | "prompt" | "unsupported";

function formatDate(iso: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
}

async function queryPermission(name: "geolocation" | "microphone"): Promise<PermissionState> {
  if (typeof navigator === "undefined" || !navigator.permissions) return "unsupported";
  try {
    // TS's PermissionName union doesn't include "microphone" in every lib
    // target — it's a real, widely supported query name at runtime.
    const status = await navigator.permissions.query({ name: name as PermissionName });
    return status.state as PermissionState;
  } catch {
    return "unsupported";
  }
}

function PermissionBadge({ state }: { state: PermissionState }) {
  const color = state === "granted" ? "text-emerald-400" : state === "denied" ? "text-red-400" : "text-white/50";
  const label = state === "granted" ? "Allowed" : state === "denied" ? "Denied" : state === "prompt" ? "Not asked yet" : "Unknown";
  return <span className={color}>{label}</span>;
}

export function DriverProfileView({
  userId,
  driverId,
  email,
  phone,
  driverName,
  driverInitials,
  avatarUrl: initialAvatarUrl,
  vehicleModel,
  vehicleRego,
  status: initialStatus,
  lastSeenAt,
  locationUpdatedAt,
  notifyEmail: initialNotifyEmail,
  notifySms: initialNotifySms,
  dispatcherPhone,
}: DriverProfileViewProps) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [avatarUrl, setAvatarUrl] = useState(initialAvatarUrl);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [status, setStatus] = useState(initialStatus);
  const [statusBusy, setStatusBusy] = useState(false);
  const [notifyEmail, setNotifyEmail] = useState(initialNotifyEmail);
  const [notifySms, setNotifySms] = useState(initialNotifySms);
  const [savingNotify, setSavingNotify] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [changingPassword, setChangingPassword] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState<{ type: "ok" | "error"; text: string } | null>(null);
  const [locationPermission, setLocationPermission] = useState<PermissionState>("unsupported");
  const [micPermission, setMicPermission] = useState<PermissionState>("unsupported");
  const [online, setOnline] = useState(true);

  useEffect(() => {
    queryPermission("geolocation").then(setLocationPermission);
    queryPermission("microphone").then(setMicPermission);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- hydration-safety: navigator.onLine is undefined during SSR
    setOnline(navigator.onLine);
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  async function handleToggleOnline() {
    if (status === "on-job") return;
    const next = status === "available" ? "offline" : "available";
    setStatusBusy(true);
    setStatus(next);
    const result = await setDriverStatus(driverId, next);
    setStatusBusy(false);
    if (!result.ok && !result.queued) setStatus(initialStatus);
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

  async function handleSaveNotifications() {
    setSavingNotify(true);
    const supabase = createClient();
    await supabase.from("profiles").update({ notify_email: notifyEmail, notify_sms: notifySms }).eq("id", userId);
    setSavingNotify(false);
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
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  return (
    <DriverShell
      driverName={driverName}
      driverInitials={driverInitials}
      vehicleModel={vehicleModel}
      vehicleRego={vehicleRego}
      status={status}
      online={online}
      statusBusy={statusBusy}
      onToggleOnline={handleToggleOnline}
      dispatcherPhone={dispatcherPhone}
    >
      <main className="flex-1 overflow-y-auto scroll-thin px-4 py-4 driver-safe-top driver-safe-x md:px-8 md:py-6">
        <div className="mx-auto flex max-w-2xl flex-col gap-4">
          <h1 className="text-lg font-semibold">Profile</h1>

          <section className="flex items-center gap-4 rounded-3xl border border-white/10 bg-white/[0.04] p-4">
            <div className="relative h-16 w-16 shrink-0">
              {avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- user-uploaded Supabase Storage URL
                <img src={avatarUrl} alt="" className="h-16 w-16 rounded-full object-cover" />
              ) : (
                <div className="flex h-16 w-16 items-center justify-center rounded-full bg-white/10 text-lg font-semibold">
                  {driverInitials}
                </div>
              )}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploadingAvatar}
                aria-label="Change profile picture"
                className="absolute -bottom-1 -right-1 flex h-7 w-7 items-center justify-center rounded-full border border-white/15 bg-black text-white/70 disabled:opacity-60"
              >
                {uploadingAvatar ? <Loader2 size={13} className="animate-spin" /> : <Camera size={13} />}
              </button>
              <input ref={fileInputRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={handleAvatarChange} />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-base font-semibold">{driverName}</p>
              <p className="truncate text-sm text-white/50">{email}</p>
              {phone && <p className="truncate text-sm text-white/50">{phone}</p>}
              <p className="mt-0.5 font-mono text-[11px] text-white/30">ID {driverId.slice(0, 8).toUpperCase()}</p>
            </div>
          </section>
          {avatarError && <p className="text-xs text-red-400">{avatarError}</p>}

          <section className="rounded-3xl border border-white/10 bg-white/[0.04] p-4">
            <h2 className="text-sm font-semibold text-white/80">Vehicle &amp; status</h2>
            <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
              <div>
                <dt className="text-xs text-white/40">Vehicle</dt>
                <dd>{vehicleModel ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-xs text-white/40">Registration</dt>
                <dd className="font-mono">{vehicleRego ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-xs text-white/40">Last location update</dt>
                <dd>{formatDate(locationUpdatedAt ?? lastSeenAt)}</dd>
              </div>
              <div>
                <dt className="text-xs text-white/40">Connection</dt>
                <dd className={`flex items-center gap-1 ${online ? "text-emerald-400" : "text-amber-300"}`}>
                  {online ? <Wifi size={12} /> : <WifiOff size={12} />}
                  {online ? "Connected" : "Offline"}
                </dd>
              </div>
            </dl>
          </section>

          <section className="rounded-3xl border border-white/10 bg-white/[0.04] p-4">
            <h2 className="text-sm font-semibold text-white/80">Permissions</h2>
            <dl className="mt-3 space-y-2 text-sm">
              <div className="flex items-center justify-between">
                <dt className="flex items-center gap-1.5 text-white/60">
                  <MapPin size={13} />
                  Location
                </dt>
                <dd>
                  <PermissionBadge state={locationPermission} />
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="flex items-center gap-1.5 text-white/60">
                  <Mic size={13} />
                  Microphone
                </dt>
                <dd>
                  <PermissionBadge state={micPermission} />
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="flex items-center gap-1.5 text-white/60">
                  <Phone size={13} />
                  Softphone (in-app calling)
                </dt>
                <dd className="text-white/40">Not available for driver accounts — use Call/Contact Dispatch</dd>
              </div>
            </dl>
          </section>

          <section className="rounded-3xl border border-white/10 bg-white/[0.04] p-4">
            <h2 className="text-sm font-semibold text-white/80">Notifications</h2>
            <div className="mt-3 flex flex-col gap-2 text-sm">
              <label className="flex items-center justify-between">
                <span>Email notifications</span>
                <input type="checkbox" checked={notifyEmail} onChange={(e) => setNotifyEmail(e.target.checked)} className="h-4 w-4" />
              </label>
              <label className="flex items-center justify-between">
                <span>SMS notifications</span>
                <input type="checkbox" checked={notifySms} onChange={(e) => setNotifySms(e.target.checked)} className="h-4 w-4" />
              </label>
              <button
                type="button"
                onClick={handleSaveNotifications}
                disabled={savingNotify}
                className="mt-1 flex items-center justify-center gap-1.5 self-start rounded-xl bg-white/10 px-3 py-1.5 text-xs font-medium disabled:opacity-60"
              >
                {savingNotify ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />}
                Save
              </button>
            </div>
          </section>

          <form onSubmit={handleChangePassword} className="rounded-3xl border border-white/10 bg-white/[0.04] p-4">
            <h2 className="text-sm font-semibold text-white/80">Change password</h2>
            <div className="mt-3 flex flex-col gap-2.5">
              <input
                type="password"
                autoComplete="new-password"
                placeholder="New password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-sm text-white placeholder:text-white/30"
              />
              <input
                type="password"
                autoComplete="new-password"
                placeholder="Confirm new password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-sm text-white placeholder:text-white/30"
              />
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={changingPassword}
                  className="flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-black disabled:opacity-60"
                >
                  {changingPassword ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />}
                  Update password
                </button>
                {passwordMessage && (
                  <span className={`text-xs ${passwordMessage.type === "ok" ? "text-emerald-400" : "text-red-400"}`}>{passwordMessage.text}</span>
                )}
              </div>
            </div>
          </form>

          <button
            type="button"
            onClick={handleSignOut}
            className="flex items-center justify-center gap-2 rounded-3xl border border-white/10 bg-white/[0.04] py-3 text-sm font-medium text-red-400"
          >
            <LogOut size={15} />
            Sign out
          </button>
        </div>
      </main>
    </DriverShell>
  );
}
