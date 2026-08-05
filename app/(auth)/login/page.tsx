"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { LogIn, Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

const inputClass =
  "w-full rounded-md border border-border bg-panel-inset px-3 py-2 text-sm text-text-primary placeholder:text-text-muted focus:border-border-strong focus:outline-none focus:ring-1 focus:ring-accent/40";
const labelClass = "mb-1.5 block text-xs font-medium text-text-secondary";

// One shared login for both agent and driver accounts — the form never
// asks for or accepts a role. Where a signed-in user lands afterward is
// decided server-side from their profile's role (proxy.ts optimistically
// via the session's app_metadata, confirmed authoritatively by each
// protected layout/page), never by anything this form submits.
function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);

    const supabase = createClient();
    const { error } = await supabase.auth.signInWithPassword({ email, password });

    if (error) {
      setError(error.message);
      setLoading(false);
      void fetch("/api/auth/log-failed-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      }).catch(() => {});
      return;
    }

    void fetch("/api/auth/log-login", { method: "POST" }).catch(() => {});

    const next = searchParams.get("next");
    router.push(next || "/");
    router.refresh();
  }

  return (
    <>
      <h1 className="text-lg font-semibold text-text-primary">Sign in</h1>
      <p className="mt-1 text-sm text-text-secondary">Welcome back to Harbour City Cabs.</p>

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
            placeholder="you@harbourcitycabs.com"
          />
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label className="text-xs font-medium text-text-secondary" htmlFor="password">
              Password
            </label>
            <Link href="/forgot-password" className="text-xs text-accent hover:text-accent-hover">
              Forgot password?
            </Link>
          </div>
          <input
            id="password"
            type="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={inputClass}
            placeholder="••••••••"
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          className="flex w-full items-center justify-center gap-2 rounded-md bg-accent px-4 py-2.5 text-sm font-semibold text-on-accent transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loading ? <Loader2 size={16} className="animate-spin" /> : <LogIn size={16} />}
          Sign in
        </button>
      </form>

      <p className="mt-5 text-center text-xs text-text-muted">
        Accounts are set up by an administrator — contact your dispatcher if you need access.
      </p>
    </>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
