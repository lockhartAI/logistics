// Server-only. Never import from a "use client" component — these read
// process.env values that must not reach the browser bundle.

export const twilioEnv = {
  get accountSid() {
    return process.env.TWILIO_ACCOUNT_SID ?? "";
  },
  get authToken() {
    return process.env.TWILIO_AUTH_TOKEN ?? "";
  },
  get phoneNumber() {
    return process.env.TWILIO_PHONE_NUMBER ?? "";
  },
  get phoneNumberSid() {
    return process.env.TWILIO_PHONE_NUMBER_SID ?? "";
  },
  get webhookBaseUrl() {
    return (process.env.TWILIO_WEBHOOK_BASE_URL ?? "").replace(/\/+$/, "");
  },
  get apiKeySid() {
    return process.env.TWILIO_API_KEY_SID ?? "";
  },
  get apiKeySecret() {
    return process.env.TWILIO_API_KEY_SECRET ?? "";
  },
  get twimlAppSid() {
    return process.env.TWILIO_TWIML_APP_SID ?? "";
  },
};

// Which env vars are still missing for the agent browser softphone
// (Access Token minting + outgoing calls) — used to give operators a
// precise, actionable error instead of a generic failure.
export function missingVoiceSdkEnvVars(): string[] {
  const missing: string[] = [];
  if (!twilioEnv.accountSid) missing.push("TWILIO_ACCOUNT_SID");
  if (!twilioEnv.apiKeySid) missing.push("TWILIO_API_KEY_SID");
  if (!twilioEnv.apiKeySecret) missing.push("TWILIO_API_KEY_SECRET");
  if (!twilioEnv.twimlAppSid) missing.push("TWILIO_TWIML_APP_SID");
  if (!twilioEnv.webhookBaseUrl) missing.push("TWILIO_WEBHOOK_BASE_URL");
  return missing;
}

// Builds an absolute callback URL from a path (+ optional query string)
// using TWILIO_WEBHOOK_BASE_URL, per the platform's explicit requirement
// that all Twilio callback URLs be generated from that env var rather than
// the request's own Host header (which is unreliable behind tunnels/proxies
// and is exactly what Twilio's request signature is computed against).
export function webhookUrl(pathAndQuery: string): string {
  const base = twilioEnv.webhookBaseUrl;
  if (!base) {
    throw new Error("TWILIO_WEBHOOK_BASE_URL is not configured");
  }
  const path = pathAndQuery.startsWith("/") ? pathAndQuery : `/${pathAndQuery}`;
  return `${base}${path}`;
}

export function pathWithQuery(request: Request): string {
  const url = new URL(request.url);
  return `${url.pathname}${url.search}`;
}
