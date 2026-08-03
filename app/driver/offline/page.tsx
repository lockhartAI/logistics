import { HarbourTaxiLogo } from "@/components/driver/HarbourTaxiLogo";

// Fully static — no cookies/headers/dynamic data — so the service worker
// can precache it at build time and serve it as the navigation fallback
// when a fresh page load happens with no network (see app/sw.ts's
// `fallbacks` config).
export default function DriverOfflinePage() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-5 driver-safe-top driver-safe-bottom driver-safe-x px-6 text-center">
      <HarbourTaxiLogo size={56} />
      <div className="space-y-1.5">
        <h1 className="text-xl font-semibold">You&apos;re offline</h1>
        <p className="max-w-xs text-sm text-white/60">
          This page needs a connection to load. If you had a job open, it&apos;ll still be there once you&apos;re back online.
        </p>
      </div>
      {/* Intentional hard navigation: the point of "Try again" is to force a
          real network request and see if connectivity is back, not a
          client-side transition that could just re-serve this same cached
          fallback. */}
      <a
        href="/driver"
        className="mt-2 rounded-full bg-emerald-500 px-6 py-3 text-sm font-semibold text-black active:bg-emerald-400"
      >
        Try again
      </a>
    </main>
  );
}
