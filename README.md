# Harbour Taxi Dispatch

A taxi dispatch platform built on Next.js and Supabase: an agent dashboard for taking phone bookings and dispatching drivers, and an installable driver PWA for accepting jobs and reporting live GPS location. Inbound taxi bookings arrive over a real phone call via Twilio Voice (speech-driven IVR), which creates a booking and offers it to the nearest available driver.

## Roles

The app has exactly two roles, enforced both by the Next.js proxy/middleware and by Postgres Row Level Security (`supabase/migrations/0008_rbac.sql`, `0009_rbac_policies.sql`) — RLS is the authoritative check; the middleware redirect is only a UX shortcut.

- **agent** — signs in at `/sign-in`, lands on `/dispatch`. Has access to the dashboard: `/dispatch`, `/booking-queue`, `/fleet-registry`, `/fleet-tracking`, `/logs`, `/settings`, and (if Twilio browser-calling credentials are configured) an in-browser SoftPhone.
- **driver** — signs in at `/sign-in`, lands on `/driver`. Only has access to the driver PWA (`/driver/**`): going online/offline, live location reporting, and accepting/updating trip status.

There is **no public sign-up**. Both roles are provisioned directly by a trusted operator using the scripts below, which write straight to the database with `DATABASE_URL` (bypassing Supabase's rate-limited signup flow and email confirmation).

## Local development

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment

```bash
cp .env.example .env.local
```

Fill in `.env.local` with real values — see the comments in `.env.example` for what each variable is and where to find it in the Supabase/Twilio consoles. `.env.local` is git-ignored and must never be committed.

### 3. Apply Supabase migrations

Migrations live in `supabase/migrations/*.sql` and are applied directly against `DATABASE_URL` (the Supabase Postgres connection string), in filename order:

```bash
node scripts/migrate.mjs
```

Every migration is written to be safe to re-run (`create ... if not exists`, guarded `do $$ ... $$` blocks) — there is no separate migration-tracking table, so this script always replays the full set from scratch.

### 4. Seed demo data (optional)

```bash
node scripts/seed.mjs
node scripts/seed-extra.mjs
```

### 5. Create an agent and a driver account

```bash
# Agent (dispatcher) account
node scripts/create-agent-user.mjs agent@example.com 'SomePassword123' "Agent Name"

# List drivers with no linked login yet
node scripts/create-driver-user.mjs

# Link a login to one of them
node scripts/create-driver-user.mjs driver@example.com 'SomePassword123' <driverId>
```

### 6. Run the dev server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) — you'll be redirected to `/sign-in`, then to `/dispatch` (agent) or `/driver` (driver) depending on the account.

### 7. Twilio in local development

Twilio needs a public HTTPS URL to call back into your local server. In development this is an [ngrok](https://ngrok.com) tunnel:

```bash
ngrok http 3000
```

Set `TWILIO_WEBHOOK_BASE_URL` in `.env.local` to the `https://*.ngrok-free.dev` (or similar) URL ngrok gives you, and set that same URL (plus `/api/voice/incoming`) as the phone number's Voice webhook in the Twilio Console. See **Twilio configuration** below for the full webhook list. Re-run this whenever your ngrok URL changes (the free tier issues a new one each time it restarts) and update both the Twilio Console and `.env.local` to match — a stale value on either side breaks signature validation.

## Supabase migrations

- `supabase/migrations/` is the source of truth for schema; apply new ones with `node scripts/migrate.mjs` against whichever `DATABASE_URL` you're targeting (local/dev vs. production Supabase project).
- Every migration must stay idempotent (guard with `if not exists` / `if exists` checks) since the runner has no "already applied" bookkeeping and always replays the full directory.
- Authorization is enforced at the database layer via Row Level Security — see `0008_rbac.sql` and `0009_rbac_policies.sql`. Changes to who-can-access-what belong in a migration, not just application code.
- Before testing in production, run `node scripts/migrate.mjs` with `DATABASE_URL` pointed at the production Supabase project so the schema is current.

## Twilio configuration

Twilio needs `TWILIO_WEBHOOK_BASE_URL` to be a stable, public HTTPS origin — used both to validate every inbound webhook's `X-Twilio-Signature` (see `lib/twilio/verify.ts`) and to build the callback URLs Twilio is given for driver-offer calls, the agent softphone, and hold music. In development that's an ngrok URL; **in production it must be the permanent Vercel domain**, e.g. `TWILIO_WEBHOOK_BASE_URL=https://your-app.vercel.app` (or your custom domain).

Configure the phone number's Voice settings in the Twilio Console (Phone Numbers → your number → Voice Configuration):

- **A call comes in**: Webhook, `HTTP POST`, URL:
  ```
  https://YOUR-PRODUCTION-DOMAIN/api/voice/incoming
  ```

All other voice endpoints (`/api/voice/gather`, `/api/voice/driver-offer`, `/api/voice/driver-response`, `/api/voice/driver-status`, `/api/voice/agent-connect`, `/api/voice/agent-connect-started`, `/api/voice/hold-music`) are called by Twilio dynamically from TwiML the app returns — they don't need to be configured separately in the Console, but they must be reachable at `{TWILIO_WEBHOOK_BASE_URL}{path}` and must stay `HTTP POST`, since signature validation is computed over the POST body.

Optional — **agent browser SoftPhone** (outgoing calls from the dashboard): create a TwiML App (Console → Voice → TwiML → TwiML Apps) with its Voice "Request URL" set to `{TWILIO_WEBHOOK_BASE_URL}/api/voice/agent-connect`, and a Signing Key (Console → Account → API keys & tokens → Create API key, "Standard" type — **not** the main Auth Token) for `TWILIO_API_KEY_SID` / `TWILIO_API_KEY_SECRET`. Without these two set, the SoftPhone UI is simply unavailable and the rest of the app is unaffected.

Every time the public base URL changes (new ngrok tunnel, new Vercel domain, custom domain added), update **both** `TWILIO_WEBHOOK_BASE_URL` and the Console's Voice webhook to match — a mismatch causes every inbound call to fail signature validation.

## Driver PWA installation

The driver PWA is scoped to `/driver` (see `app/manifest.ts`, `app/driver/serwist/[path]/route.ts`) — the operator dashboard is a normal web app and isn't installable.

1. On a phone, sign in as a driver and land on `/driver`.
2. **iOS (Safari)**: Share → "Add to Home Screen".
   **Android (Chrome)**: menu (⋮) → "Install app" / "Add to Home screen".
3. Launch it from the home screen icon — it opens full-screen with no browser chrome.
4. Grant location permission when prompted (required for live GPS reporting while online).

The service worker (`app/sw.ts`, bundled via `@serwist/turbopack`) precaches the driver app shell so `/driver/offline` still renders without a network connection.

## Production deployment

1. Push to `main` on GitHub — the Vercel project is connected to this repository, so every push to `main` triggers a new production deployment automatically, and every other branch/PR gets a preview deployment.
2. All secrets live in Vercel's encrypted Environment Variables (Project Settings → Environment Variables), scoped to Production and Preview — never in the repo. See `.env.example` for the full list and what each one is for.
3. Supabase Auth → URL Configuration must include the production Vercel domain in **Redirect URLs** (and as the **Site URL**) or sign-in/password-reset redirects will fail.
4. `TWILIO_WEBHOOK_BASE_URL` in Vercel must be the production domain, and the Twilio Console's Voice webhook must point at `https://YOUR-PRODUCTION-DOMAIN/api/voice/incoming` — see **Twilio configuration** above.
5. Run `node scripts/migrate.mjs` against the production `DATABASE_URL` before testing, so the live schema matches `supabase/migrations/`.

## Tech stack

- [Next.js](https://nextjs.org) (App Router, Turbopack)
- [Supabase](https://supabase.com) — Postgres, Auth, Row Level Security, Realtime (live location + booking updates)
- [Twilio](https://www.twilio.com) — inbound Voice IVR, driver-offer calls, browser SoftPhone
- [Serwist](https://serwist.pages.dev) — service worker / installable driver PWA
