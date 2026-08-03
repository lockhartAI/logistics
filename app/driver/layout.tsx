import type { Metadata, Viewport } from "next";
import { SerwistProvider } from "@serwist/turbopack/react";
import "./driver.css";

export const metadata: Metadata = {
  title: "Harbour Taxi Driver",
  description: "Accept jobs, navigate to pickups and manage trips as a Harbour Taxi driver.",
  appleWebApp: {
    title: "Harbour Taxi",
    statusBarStyle: "black-translucent",
  },
};

export const viewport: Viewport = {
  themeColor: "#000000",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  colorScheme: "dark",
};

// Completely separate from the operator dashboard: no Sidebar/AppShell,
// no shared theme tokens (see driver.css) — just a full-height black
// canvas. Every /driver/** page renders inside this shell.
export default function DriverLayout({ children }: { children: React.ReactNode }) {
  return (
    <SerwistProvider swUrl="/driver/serwist/sw.js" cacheOnNavigation reloadOnOnline options={{ scope: "/driver" }}>
      <div className="driver-app flex-1 min-h-0 flex flex-col overflow-y-auto">{children}</div>
    </SerwistProvider>
  );
}
