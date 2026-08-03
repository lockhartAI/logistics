"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, Loader2, MailCheck } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

const inputClass =
  "w-full rounded-md border border-border bg-panel-inset px-3 py-2 text-sm text-text-primary placeholder:text-text-muted focus:border-border-strong focus:outline-none focus:ring-1 focus:ring-accent/40";
const labelClass = "mb-1.5 block text-xs font-medium text-text-secondary";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);

    const supabase = createClient();
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/auth/confirm`,
    });

    if (error) {
      setError(error.message);
      setLoading(false);
      return;
    }

    setSent(true);
    setLoading(false);
  }

  if (sent) {
    return (
      <div className="text-center">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-accent-soft text-accent">
          <MailCheck size={20} />
        </div>
        <h1 className="mt-3 text-lg font-semibold text-text-primary">Check your email</h1>
        <p className="mt-1.5 text-sm text-text-secondary">
          If an account exists for <span className="text-text-primary">{email}</span>, a
          password reset link is on its way.
        </p>
        <Link
          href="/login"
          className="mt-5 inline-flex items-center gap-1.5 text-sm font-medium text-accent hover:text-accent-hover"
        >
          <ArrowLeft size={14} />
          Back to sign in
        </Link>
      </div>
    );
  }

  return (
    <>
      <h1 className="text-lg font-semibold text-text-primary">Reset your password</h1>
      <p className="mt-1 text-sm text-text-secondary">
        Enter your email and we&apos;ll send you a reset link.
      </p>

      <form className="mt-5 space-y-4" onSubmit={handleSubmit}>
        {error && (
          <div className="rounded-md border border-status-red/30 bg-status-red-soft px-3 py-2 text-xs text-status-red">
            {error}
          </div>
        )}

        <div>
          <label className={labelClass} htmlFor="email">Email</label>
          <input
            id="email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={inputClass}
            placeholder="you@company.com"
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          className="flex w-full items-center justify-center gap-2 rounded-md bg-accent px-4 py-2.5 text-sm font-semibold text-on-accent transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loading && <Loader2 size={16} className="animate-spin" />}
          Send reset link
        </button>
      </form>

      <p className="mt-5 text-center text-xs text-text-secondary">
        <Link href="/login" className="inline-flex items-center gap-1.5 font-medium text-accent hover:text-accent-hover">
          <ArrowLeft size={14} />
          Back to sign in
        </Link>
      </p>
    </>
  );
}
