import twilio from "twilio";
import { pathWithQuery, twilioEnv, webhookUrl } from "./env";

// Reads the raw x-www-form-urlencoded body Twilio always POSTs and returns
// both the parsed field map (needed for signature validation) and the
// original params object callers use to read individual fields.
export async function parseTwilioForm(request: Request): Promise<Record<string, string>> {
  const formData = await request.formData();
  const params: Record<string, string> = {};
  for (const [key, value] of formData.entries()) {
    params[key] = String(value);
  }
  return params;
}

// Validates the X-Twilio-Signature header against TWILIO_AUTH_TOKEN. In
// development, with no auth token configured yet (the credentials haven't
// been pasted into .env.local), validation is skipped with a console
// warning so the flow stays locally testable — this bypass never applies
// in production, where a missing/invalid signature always rejects.
export async function verifyTwilioRequest(request: Request, params: Record<string, string>): Promise<boolean> {
  const authToken = twilioEnv.authToken;

  if (!authToken) {
    if (process.env.NODE_ENV === "production") return false;
    console.warn("[twilio] TWILIO_AUTH_TOKEN not set — signature validation skipped (development only).");
    return true;
  }

  const signature = request.headers.get("x-twilio-signature");
  if (!signature || !twilioEnv.webhookBaseUrl) return false;

  const url = webhookUrl(pathWithQuery(request));
  return twilio.validateRequest(authToken, signature, url, params);
}
