// One-time, idempotent setup: ensures the public "avatars" Supabase Storage
// bucket exists, used by the Admin/Driver Profile pages' "change profile
// picture" upload. Safe to re-run — no-ops if the bucket already exists.
// Requires SUPABASE_SERVICE_ROLE_KEY (see scripts/create-master-and-driver-accounts.mjs
// for where to get it) — server-only, never used client-side.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { config } from "dotenv";

const projectRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
config({ path: path.join(projectRoot, ".env.local") });

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SERVICE_ROLE_KEY || !SUPABASE_URL) {
  console.error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in .env.local.");
  process.exit(1);
}

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { autoRefreshToken: false, persistSession: false } });

const { data: buckets, error: listError } = await admin.storage.listBuckets();
if (listError) throw listError;

if (buckets?.some((b) => b.name === "avatars")) {
  console.log("avatars bucket already exists — nothing to do.");
  process.exit(0);
}

const { error: createError } = await admin.storage.createBucket("avatars", {
  public: true,
  fileSizeLimit: 2 * 1024 * 1024, // 2MB
  allowedMimeTypes: ["image/png", "image/jpeg", "image/webp"],
});
if (createError) throw createError;

console.log("Created public 'avatars' storage bucket.");
