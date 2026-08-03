"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Device, type Call } from "@twilio/voice-sdk";
import { describeSoftPhoneError } from "@/lib/softphone/errors";

export type SoftPhoneStatus =
  | "initializing"
  | "not-configured"
  | "unsupported"
  | "idle"
  | "incoming"
  | "dialing"
  | "ringing"
  | "connected"
  | "reconnecting"
  | "disconnected"
  | "failed";

export interface SoftPhoneCallInfo {
  direction: "incoming" | "outgoing";
  to: string | null;
  from: string | null;
  label: string | null;
  conferenceName: string | null;
}

export interface SoftPhoneState {
  status: SoftPhoneStatus;
  error: string | null;
  configHint: string | null;
  call: SoftPhoneCallInfo | null;
  muted: boolean;
  held: boolean;
  holdBusy: boolean;
  durationSec: number;
}

const INITIAL_STATE: SoftPhoneState = {
  status: "initializing",
  error: null,
  configHint: null,
  call: null,
  muted: false,
  held: false,
  holdBusy: false,
  durationSec: 0,
};

async function fetchToken(): Promise<{ token: string } | { error: string; hint: string | null }> {
  try {
    const res = await fetch("/api/voice/token", { method: "POST" });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      return { error: (data && data.error) || `Couldn't start the softphone (${res.status})`, hint: data?.detail ?? null };
    }
    return { token: data.token };
  } catch {
    return { error: "Couldn't reach the server to start the softphone.", hint: null };
  }
}

// Owns a single Twilio Voice SDK Device for the whole dashboard session —
// see components/softphone/SoftPhoneProvider.tsx, which is the only place
// this hook should actually be called; everything else consumes it via
// that provider's context so there's only ever one Device per tab.
export function useSoftPhone(): SoftPhoneState & {
  dial: (phoneNumber: string, label?: string) => void;
  answer: () => void;
  reject: () => void;
  hangUp: () => void;
  toggleMute: () => void;
  toggleHold: () => Promise<void>;
  sendDigits: (digits: string) => void;
  dismissError: () => void;
  retry: () => void;
} {
  const [state, setState] = useState<SoftPhoneState>(INITIAL_STATE);
  const deviceRef = useRef<Device | null>(null);
  const activeCallRef = useRef<Call | null>(null);
  const startedAtRef = useRef<number | null>(null);
  const [retryToken, setRetryToken] = useState(0);

  const patch = useCallback((partial: Partial<SoftPhoneState>) => {
    setState((s) => ({ ...s, ...partial }));
  }, []);

  const disconnectTimeoutRef = useRef<number | null>(null);

  const resetToIdle = useCallback(() => {
    if (disconnectTimeoutRef.current !== null) {
      window.clearTimeout(disconnectTimeoutRef.current);
      disconnectTimeoutRef.current = null;
    }
    activeCallRef.current = null;
    startedAtRef.current = null;
    setState((s) => ({ ...s, status: "idle", call: null, muted: false, held: false, holdBusy: false, durationSec: 0 }));
  }, []);

  // Shows a brief "disconnected" summary (final duration still visible)
  // before returning to idle, instead of a call just vanishing.
  const finishCall = useCallback(() => {
    activeCallRef.current = null;
    setState((s) => ({ ...s, status: "disconnected", held: false, holdBusy: false }));
    disconnectTimeoutRef.current = window.setTimeout(() => {
      startedAtRef.current = null;
      setState((s) => ({ ...s, status: "idle", call: null, muted: false, held: false, holdBusy: false, durationSec: 0 }));
      disconnectTimeoutRef.current = null;
    }, 2500);
  }, []);

  const attachCallListeners = useCallback(
    (call: Call, direction: "incoming" | "outgoing") => {
      call.on("accept", () => {
        startedAtRef.current = Date.now();
        patch({ status: "connected", durationSec: 0 });
      });
      call.on("ringing", () => patch({ status: "ringing" }));
      call.on("reconnecting", () => patch({ status: "reconnecting" }));
      call.on("reconnected", () => patch({ status: "connected" }));
      call.on("disconnect", finishCall);
      call.on("cancel", resetToIdle);
      call.on("reject", resetToIdle);
      call.on("mute", (isMuted: boolean) => patch({ muted: isMuted }));
      call.on("error", (err: unknown) => {
        console.error("[softphone] Call error", err);
        patch({ status: "failed", error: describeSoftPhoneError(err) });
      });

      if (direction === "incoming") {
        patch({
          status: "incoming",
          call: {
            direction,
            to: null,
            from: call.parameters?.From ?? null,
            label: call.parameters?.From ?? "Incoming call",
            conferenceName: null,
          },
        });
      }
    },
    [patch, resetToIdle, finishCall]
  );

  const initDevice = useCallback(async () => {
    // Deliberately no setState before this first await — state already
    // starts at "initializing" (see INITIAL_STATE), so there's nothing to
    // set synchronously here, and calling patch() before an await would be
    // a synchronous setState in an effect body (see the useEffect below).
    const result = await fetchToken();
    if ("error" in result) {
      patch({ status: "not-configured", error: result.error, configHint: result.hint });
      return;
    }

    if (!Device.isSupported) {
      patch({ status: "unsupported", error: "This browser doesn't support voice calling." });
      return;
    }

    try {
      const device = new Device(result.token, { logLevel: "error" });
      deviceRef.current = device;

      device.on("registered", () => patch({ status: "idle" }));
      device.on("error", (err: unknown) => {
        console.error("[softphone] Device error", err);
        patch({ status: "failed", error: describeSoftPhoneError(err) });
      });
      device.on("tokenWillExpire", async () => {
        const refreshed = await fetchToken();
        if ("token" in refreshed) deviceRef.current?.updateToken(refreshed.token);
      });
      device.on("incoming", (call: Call) => {
        activeCallRef.current = call;
        attachCallListeners(call, "incoming");
      });

      await device.register();
    } catch (err) {
      console.error("[softphone] Failed to initialize device", err);
      patch({ status: "failed", error: describeSoftPhoneError(err) });
    }
  }, [patch, attachCallListeners]);

  useEffect(() => {
    // Initializing a Twilio Device is exactly the "synchronize with an
    // external system" case useEffect exists for (fetch a token, open a
    // signaling connection, register event listeners). The lint rule
    // flags this because initDevice eventually calls patch()/setState
    // internally, but every one of those calls happens after a real
    // await (token fetch, device.register()) — never synchronously
    // within this effect body — so it doesn't cause the cascading
    // re-render the rule is protecting against.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void initDevice();
    return () => {
      deviceRef.current?.destroy();
      deviceRef.current = null;
      if (disconnectTimeoutRef.current !== null) {
        window.clearTimeout(disconnectTimeoutRef.current);
        disconnectTimeoutRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [retryToken]);

  // Live call timer while connected.
  useEffect(() => {
    if (state.status !== "connected") return;
    const id = window.setInterval(() => {
      if (startedAtRef.current) {
        setState((s) => ({ ...s, durationSec: Math.floor((Date.now() - startedAtRef.current!) / 1000) }));
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [state.status]);

  const dial = useCallback(
    (phoneNumber: string, label?: string) => {
      const device = deviceRef.current;
      if (!device || state.status === "not-configured" || state.status === "unsupported") return;

      const conferenceName = `agent-${crypto.randomUUID()}`;
      patch({
        status: "dialing",
        error: null,
        call: { direction: "outgoing", to: phoneNumber, from: null, label: label ?? phoneNumber, conferenceName },
      });

      device
        .connect({ params: { To: phoneNumber, ConferenceName: conferenceName } })
        .then((twilioCall) => {
          activeCallRef.current = twilioCall;
          attachCallListeners(twilioCall, "outgoing");
        })
        .catch((err: unknown) => {
          console.error("[softphone] Failed to place call", err);
          patch({ status: "failed", error: describeSoftPhoneError(err) });
        });
    },
    [patch, attachCallListeners, state.status]
  );

  const answer = useCallback(() => {
    activeCallRef.current?.accept();
  }, []);

  const reject = useCallback(() => {
    if (state.status === "incoming") activeCallRef.current?.reject();
    else activeCallRef.current?.disconnect();
  }, [state.status]);

  const hangUp = useCallback(() => {
    activeCallRef.current?.disconnect();
  }, []);

  const toggleMute = useCallback(() => {
    const call = activeCallRef.current;
    if (!call) return;
    call.mute(!call.isMuted());
  }, []);

  const toggleHold = useCallback(async () => {
    const conferenceName = state.call?.conferenceName;
    if (!conferenceName || state.status !== "connected") return;

    const nextHold = !state.held;
    patch({ holdBusy: true });
    try {
      const res = await fetch(`/api/voice/calls/${encodeURIComponent(conferenceName)}/hold`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ hold: nextHold }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error ?? "Couldn't update hold.");
      patch({ held: nextHold, holdBusy: false });
    } catch (err) {
      console.error("[softphone] Failed to toggle hold", err);
      patch({ holdBusy: false, error: err instanceof Error ? err.message : "Couldn't update hold." });
    }
  }, [state.call, state.status, state.held, patch]);

  const sendDigits = useCallback((digits: string) => {
    activeCallRef.current?.sendDigits(digits);
  }, []);

  const dismissError = useCallback(() => patch({ error: null }), [patch]);

  const retry = useCallback(() => {
    if (disconnectTimeoutRef.current !== null) {
      window.clearTimeout(disconnectTimeoutRef.current);
      disconnectTimeoutRef.current = null;
    }
    deviceRef.current?.destroy();
    deviceRef.current = null;
    setState(INITIAL_STATE);
    setRetryToken((n) => n + 1);
  }, []);

  return { ...state, dial, answer, reject, hangUp, toggleMute, toggleHold, sendDigits, dismissError, retry };
}
