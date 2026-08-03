// Client-side counterpart to lib/twilio/error.ts's describeTwilioError —
// that one formats errors from the `twilio` REST SDK (server-only); this
// one formats errors from the browser-side @twilio/voice-sdk, which has a
// different shape (TwilioError: code/name/description/originalError).
export function describeSoftPhoneError(err: unknown): string {
  if (err && typeof err === "object") {
    const e = err as { name?: unknown; code?: unknown; message?: unknown; description?: unknown; originalError?: { name?: unknown } };

    const originalName = typeof e.originalError?.name === "string" ? e.originalError.name : null;
    const name = typeof e.name === "string" ? e.name : null;
    if (originalName === "NotAllowedError" || (name && name.toLowerCase().includes("permission"))) {
      return "Microphone access is blocked. Allow microphone access for this site in your browser settings, then try again.";
    }

    const code = typeof e.code === "number" ? e.code : null;
    const message = (typeof e.message === "string" && e.message) || (typeof e.description === "string" && e.description) || "Something went wrong with the call.";
    return code !== null ? `${message} (Twilio error ${code})` : message;
  }
  return err instanceof Error ? err.message : "Something went wrong with the call.";
}
