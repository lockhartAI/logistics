import { createSerwistRoute } from "@serwist/turbopack";

// Serves the bundled service worker (app/sw.ts) at /driver/serwist/sw.js.
// The route always responds with `Service-Worker-Allowed: /` (Serwist's
// own behavior, not configurable here), which is what lets a script served
// from this nested path still register with the wider scope "/driver" —
// see app/driver/layout.tsx's <SerwistProvider options={{ scope: "/driver" }}>.
export const { dynamic, dynamicParams, revalidate, generateStaticParams, GET } = createSerwistRoute({
  swSrc: "app/sw.ts",
  additionalPrecacheEntries: [{ url: "/driver/offline", revision: "1" }],
  useNativeEsbuild: true,
});
