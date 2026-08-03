"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, Loader2, CheckCircle2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

const inputClass =
  "w-full rounded-md border border-border bg-panel-inset px-3 py-2 text-sm text-text-primary placeholder:text-text-muted focus:border-border-strong focus:outline-none focus:ring-1 focus:ring-accent/40";
const labelClass = "mb-1.5 block text-xs font-medium text-text-secondary";

export default function ResetPasswordPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }

    setLoading(true);
    const supabase = createClient();
    const { error } = await supabase.auth.updateUser({ password });

    if (error) {
      setError(error.message);
      setLoading(false);
      return;
    }

    setSuccess(true);
    setLoading(false);
    setTimeout(() => {
      router.push("/dispatch");
      router.refresh();
    }, 1200);
  }

  if (success) {
    return (
      <div className="text-center">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-status-green-soft text-status-green">
          <CheckCircle2 size={20} />
        </div>
        <h1 className="mt-3 text-lg font-semibold text-text-primary">Password updated</h1>
        <p className="mt-1.5 text-sm text-text-secondary">Taking you to the dispatch console…</p>
      </div>
    );
  }

  return (
    <>
      <h1 className="text-lg font-semibold text-text-primary">Set a new password</h1>
      <p className="mt-1 text-sm text-text-secondary">Choose a new password for your account.</p>

      <form className="mt-5 space-y-4" onSubmit={handleSubmit}>
        {error && (
          <div className="rounded-md border border-status-red/30 bg-status-red-soft px-3 py-2 text-xs text-status-red">
            {error}
          </div>
        )}

        <div>
          <label className={labelClass} htmlFor="password">New password</label>
          <input
            id="password"
            type="password"
            required
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={inputClass}
            placeholder="At least 8 characters"
          />
        </div>

        <div>
          <label className={labelClass} htmlFor="confirmPassword">Confirm new password</label>
          <input
            id="confirmPassword"
            type="password"
            required
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            className={inputClass}
            placeholder="••••••••"
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          className="flex w-full items-center justify-center gap-2 rounded-md bg-accent px-4 py-2.5 text-sm font-semibold text-on-accent transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loading ? <Loader2 size={16} className="animate-spin" /> : <KeyRound size={16} />}
          Update password
        </button>
      </form>
    </>
  );
}
