import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

const AUTH_ONLY_PATHS = ["/login", "/forgot-password"];

// Exact Twilio webhook paths only — deliberately NOT a "/api/voice" prefix
// bypass. /api/voice/token (mints Access Tokens) and /api/voice/calls/**
// (agent-triggered hold) are real dashboard endpoints that must stay
// behind the normal auth check below; only these specific Twilio-called
// webhooks skip it, verified instead by their own X-Twilio-Signature check
// (see lib/twilio/verify.ts).
const TWILIO_WEBHOOK_PATHS = [
  "/api/voice/incoming",
  "/api/voice/gather",
  "/api/voice/driver-offer",
  "/api/voice/driver-response",
  "/api/voice/driver-status",
  "/api/voice/agent-connect",
  "/api/voice/agent-connect-started",
  "/api/voice/outgoing",
  "/api/voice/hold-music",
];

// Driver PWA infrastructure that must load before/without a session — a
// signed-out visitor still needs the service worker, manifest icons and
// offline fallback to reach the app shell that then prompts them to log
// in. The actual console (/driver) is NOT in this list — Phase 3.5 gives
// drivers real accounts, so it now requires sign-in like everything else.
const DRIVER_PWA_PUBLIC_PATHS = ["/driver/offline", "/driver/serwist", "/driver/icon.png", "/driver/apple-icon.png"];

// A failed sign-in, by definition, happens with no session yet — this is
// the one API route that must be reachable while signed out so the /login
// page can still record it (see app/api/auth/log-failed-login/route.ts,
// which uses the DATABASE_URL pool rather than an RLS-scoped client).
const UNAUTHENTICATED_API_PATHS = ["/api/auth/log-failed-login"];

const ALWAYS_ALLOWED_PATHS = [
  "/reset-password",
  "/auth/confirm",
  "/sw.js",
  "/manifest.webmanifest",
  ...DRIVER_PWA_PUBLIC_PATHS,
  ...TWILIO_WEBHOOK_PATHS,
  ...UNAUTHENTICATED_API_PATHS,
];

// Page prefixes that belong exclusively to the agent dashboard — used to
// bounce a driver session back to /driver if they land here directly
// (typed URL, stale bookmark, etc). This is an optimistic UX redirect
// only: the (dashboard) layout re-checks the real profiles.role itself.
const AGENT_ONLY_PATHS = ["/dispatch", "/booking-queue", "/fleet-registry", "/fleet-tracking", "/logs", "/settings", "/profile"];

type AppRole = "agent" | "driver";

function roleHome(role: AppRole): string {
  return role === "driver" ? "/driver" : "/dispatch";
}

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          for (const { name, value } of cookiesToSet) {
            request.cookies.set(name, value);
          }
          response = NextResponse.next({ request });
          for (const { name, value, options } of cookiesToSet) {
            response.cookies.set(name, value, options);
          }
        },
      },
    }
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname } = request.nextUrl;

  if (ALWAYS_ALLOWED_PATHS.some((p) => pathname.startsWith(p))) {
    return response;
  }

  const isAuthOnlyPath = AUTH_ONLY_PATHS.some((p) => pathname.startsWith(p));

  if (!user) {
    if (isAuthOnlyPath) return response;
    // API routes are called with fetch(), not navigated to — a redirect
    // would either be silently followed (masking the failure as a 200 of
    // the /login HTML) or surfaced as an opaque, un-debuggable network
    // error. A real 401 lets callers handle it like any other API error.
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Sign in required" }, { status: 401 });
    }
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }

  // Optimistic only — mirrored from profiles.role by a DB trigger
  // (see supabase/migrations/0008_rbac.sql) purely so this doesn't need a
  // database round-trip on every request. The authoritative check is the
  // profiles.role lookup each protected layout/page/route does itself.
  const role: AppRole = user.app_metadata?.role === "driver" ? "driver" : "agent";

  if (isAuthOnlyPath || pathname === "/") {
    const url = request.nextUrl.clone();
    url.pathname = roleHome(role);
    url.search = "";
    return NextResponse.redirect(url);
  }

  if (role !== "agent" && AGENT_ONLY_PATHS.some((p) => pathname.startsWith(p))) {
    const url = request.nextUrl.clone();
    url.pathname = "/driver";
    url.search = "";
    return NextResponse.redirect(url);
  }

  // A master admin "viewing as" a driver keeps their real agent session and
  // JWT — this is an optimistic allow only; app/driver/page.tsx is what
  // authoritatively re-checks profiles.is_master_admin server-side before
  // rendering anything for the impersonated driver.
  const isAdminImpersonating = pathname === "/driver" && request.nextUrl.searchParams.has("impersonate");

  if (role !== "driver" && pathname.startsWith("/driver") && !isAdminImpersonating) {
    const url = request.nextUrl.clone();
    url.pathname = "/dispatch";
    url.search = "";
    return NextResponse.redirect(url);
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
