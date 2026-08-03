const NUMBER_WORDS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
};

// Twilio's speech recognizer returns plain text ("two", "2 people"); DTMF
// gives raw digits. Accepts either, capped to a realistic taxi capacity.
export function parsePassengerCount(speech: string | null, digits: string | null): number | null {
  if (digits) {
    const n = parseInt(digits, 10);
    if (n >= 1 && n <= 8) return n;
  }
  if (speech) {
    const cleaned = speech.toLowerCase().trim();
    const digitMatch = cleaned.match(/\d+/);
    if (digitMatch) {
      const n = parseInt(digitMatch[0], 10);
      if (n >= 1 && n <= 8) return n;
    }
    for (const [word, n] of Object.entries(NUMBER_WORDS)) {
      if (cleaned.includes(word)) return n;
    }
  }
  return null;
}

export function isAffirmative(speech: string | null, digits: string | null): boolean {
  if (digits === "1") return true;
  if (digits === "2") return false;
  if (!speech) return false;
  return /\b(yes|yeah|yep|yup|correct|confirm|right|good|okay|ok)\b/i.test(speech);
}

export function isNegative(speech: string | null, digits: string | null): boolean {
  if (digits === "2") return true;
  if (digits === "1") return false;
  if (!speech) return false;
  return /\b(no|nope|wrong|incorrect|cancel|start over|redo)\b/i.test(speech);
}
