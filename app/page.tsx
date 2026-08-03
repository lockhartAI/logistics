import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

// proxy.ts optimistically redirects "/" based on the session's role claim
// before this ever renders, but that's a UX shortcut, not the security
// boundary — this authoritatively re-checks the real profiles.role via a
// session-bound query (RLS-scoped to the caller's own row) rather than
// trusting the JWT claim alone.
export default async function RootPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();

  redirect(profile?.role === "driver" ? "/driver" : "/dispatch");
}
