// Persists driver actions that failed to reach the server while offline, so
// they can be replayed once the connection returns. Only "safe" actions are
// queued here — see lib/driver/api.ts for which ones (never trip completion,
// per the "never falsely mark a trip complete" requirement).
export interface QueuedRequest {
  id: string;
  url: string;
  method: string;
  body: unknown;
  label: string;
  createdAt: number;
}

const STORAGE_KEY = "harbour-taxi-driver-offline-queue-v1";

function readQueue(): QueuedRequest[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as QueuedRequest[]) : [];
  } catch {
    return [];
  }
}

function writeQueue(queue: QueuedRequest[]): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(queue));
}

export function enqueue(url: string, method: string, body: unknown, label: string): QueuedRequest {
  const entry: QueuedRequest = { id: crypto.randomUUID(), url, method, body, label, createdAt: Date.now() };
  writeQueue([...readQueue(), entry]);
  return entry;
}

export function getQueue(): QueuedRequest[] {
  return readQueue();
}

function removeFromQueue(id: string): void {
  writeQueue(readQueue().filter((r) => r.id !== id));
}

// Replays queued requests in order. Stops at the first one that still can't
// reach the network (rather than reordering), so a burst of reconnect
// attempts doesn't fire everything out of sequence.
export async function flushQueue(onResult?: (req: QueuedRequest, ok: boolean) => void): Promise<void> {
  for (const req of readQueue()) {
    try {
      const res = await fetch(req.url, {
        method: req.method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(req.body),
      });
      if (res.ok) {
        removeFromQueue(req.id);
        onResult?.(req, true);
      } else {
        // Server rejected it outright (e.g. 404/409/403) — retrying the
        // same request won't help, so drop it rather than looping forever.
        removeFromQueue(req.id);
        onResult?.(req, false);
      }
    } catch {
      // Still offline — leave the rest of the queue intact and stop.
      break;
    }
  }
}
