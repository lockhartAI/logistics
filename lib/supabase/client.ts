import { createBrowserClient } from "@supabase/ssr";

// Cookie-backed client for "use client" components — form submissions,
// sign in/up, and dashboard mutations (assign driver, change status, etc).
export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!
  );
}
