"use client";

import { createContext, useContext } from "react";
import { useSoftPhone } from "@/hooks/useSoftPhone";

type SoftPhoneContextValue = ReturnType<typeof useSoftPhone>;

const SoftPhoneContext = createContext<SoftPhoneContextValue | null>(null);

// Owns the single Twilio Device for the whole dashboard session. Mounted
// once in components/AppShell.tsx — every call button and the SoftPhone
// panel itself read from this same context instead of each creating their
// own Device (which would each try to register the same identity and
// fight over incoming calls).
export function SoftPhoneProvider({ children }: { children: React.ReactNode }) {
  const softphone = useSoftPhone();
  return <SoftPhoneContext.Provider value={softphone}>{children}</SoftPhoneContext.Provider>;
}

export function useSoftPhoneContext(): SoftPhoneContextValue {
  const ctx = useContext(SoftPhoneContext);
  if (!ctx) {
    throw new Error("useSoftPhoneContext must be used within a SoftPhoneProvider");
  }
  return ctx;
}

export function isCallActive(status: SoftPhoneContextValue["status"]): boolean {
  return status === "dialing" || status === "ringing" || status === "connected" || status === "incoming" || status === "reconnecting";
}
