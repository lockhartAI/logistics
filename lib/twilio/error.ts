// Twilio's Node SDK throws a RestException with a Twilio-specific numeric
// `code` (e.g. 21211 "Invalid 'To' Phone Number") distinct from the HTTP
// `status`, plus a `moreInfo` docs link. Extracting these means real
// failures ("number not verified on trial account", "invalid number",
// "not a valid phone number") show up in System Logs and the console
// instead of being flattened into a generic "call failed" message.
export function describeTwilioError(err: unknown): string {
  if (err && typeof err === "object") {
    const e = err as { code?: unknown; status?: unknown; message?: unknown; moreInfo?: unknown };
    const code = typeof e.code === "number" || typeof e.code === "string" ? e.code : null;
    const message = typeof e.message === "string" ? e.message : "Unknown error";
    const status = typeof e.status === "number" ? e.status : null;
    const parts = [code !== null ? `Twilio error ${code}` : status !== null ? `HTTP ${status}` : "Twilio error", message];
    return parts.join(": ");
  }
  return err instanceof Error ? err.message : String(err);
}
