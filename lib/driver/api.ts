import { enqueue } from "./offlineQueue";
import type { DriverStatus } from "../types";

export interface ApiResult<T = unknown> {
  ok: boolean;
  queued?: boolean;
  error?: string;
  data?: T;
}

async function postJson<T>(url: string, body: unknown): Promise<ApiResult<T>> {
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      return { ok: false, error: (data && typeof data === "object" && "error" in data ? String(data.error) : null) ?? `Request failed (${res.status})` };
    }
    return { ok: true, data: data as T };
  } catch {
    return { ok: false, error: "network" };
  }
}

// Toggling online/offline is safe to queue and replay later — going
// "available" or "offline" a few seconds late doesn't corrupt anything.
export async function setDriverStatus(driverId: string, status: Extract<DriverStatus, "available" | "offline">): Promise<ApiResult> {
  const url = "/api/driver/status";
  const body = { driverId, status };
  const result = await postJson(url, body);
  if (!result.ok && result.error === "network") {
    enqueue(url, "POST", body, `Go ${status}`);
    return { ok: false, queued: true };
  }
  return result;
}

// Location pings are never queued — a stale GPS fix synced minutes later
// is actively misleading, not just late, so failed pings are simply dropped.
export async function sendLocationUpdate(
  driverId: string,
  point: { lat: number; lng: number; heading: number | null; speed: number | null }
): Promise<ApiResult> {
  return postJson("/api/driver/location", { driverId, ...point });
}

export async function respondToOffer(
  offerId: string,
  deliveryId: string,
  driverId: string,
  response: "accept" | "reject"
): Promise<ApiResult<{ status: string; reference?: string }>> {
  // Deliberately not queued: an offer has other drivers waiting behind it
  // in the escalation chain, so a stale accept/reject replayed minutes
  // later could double-book or wrongly release a driver.
  return postJson(`/api/driver/offers/${offerId}/respond`, { response, deliveryId, driverId });
}

type JobAction = "en-route" | "arrived" | "collected" | "completed";

export async function updateJobStatus(
  deliveryId: string,
  driverId: string,
  action: JobAction
): Promise<ApiResult<{ status: string }>> {
  const url = `/api/driver/jobs/${deliveryId}/status`;
  const body = { driverId, action };
  const result = await postJson<{ status: string }>(url, body);

  if (!result.ok && result.error === "network") {
    // "completed" is never silently queued — the driver must see a clear
    // pending/retry state, never a false "trip completed". The other
    // progress actions are safe to queue: they're just informational
    // milestones the operator dashboard displays.
    if (action !== "completed") {
      enqueue(url, "POST", body, `Mark ${action}`);
      return { ok: false, queued: true };
    }
  }
  return result;
}
