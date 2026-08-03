// Driver phone numbers are stored/displayed in local Australian format
// ("0412 887 331") throughout the UI, but Twilio's Calls API requires
// E.164 ("+61412887331") — dialling the raw local-format string is
// rejected with Twilio error 21211 ("Invalid 'To' Phone Number"), which
// was the actual cause behind every outbound driver call failing.
export function toE164Au(raw: string): string | null {
  const trimmed = raw.trim();
  if (trimmed.startsWith("+")) {
    const digits = trimmed.slice(1).replace(/\D/g, "");
    return digits.length >= 8 ? `+${digits}` : null;
  }

  const digits = trimmed.replace(/\D/g, "");
  if (digits.length === 10 && digits.startsWith("0")) {
    return `+61${digits.slice(1)}`;
  }
  if (digits.length === 9) {
    // Local number missing its leading 0 (e.g. copy/paste artifact).
    return `+61${digits}`;
  }
  if (digits.length === 11 && digits.startsWith("61")) {
    return `+${digits}`;
  }
  return null;
}
