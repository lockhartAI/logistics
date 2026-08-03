import type { MetadataRoute } from "next";

// Root-only by Next.js convention (app/manifest.ts can't be colocated per
// segment), but scope/start_url restrict it to the driver PWA — the
// operator dashboard gets a harmless <link rel="manifest"> tag but isn't
// installable through it since it falls outside this scope.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Harbour Taxi Driver",
    short_name: "Harbour Taxi",
    description: "Accept jobs, navigate to pickups and manage trips as a Harbour Taxi driver.",
    start_url: "/driver",
    scope: "/driver",
    display: "standalone",
    orientation: "portrait",
    background_color: "#000000",
    theme_color: "#000000",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
