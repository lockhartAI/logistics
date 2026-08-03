import type { NextConfig } from "next";
import { withSerwist } from "@serwist/turbopack";

const nextConfig: NextConfig = {
  /* config options here */
};

// @serwist/next's classic webpack plugin can't run under Turbopack (this
// project's default bundler — see package.json's dev/build scripts, no
// --webpack flag). @serwist/turbopack is Serwist's own Turbopack-native
// integration: the service worker is served by a Route Handler
// (app/driver/serwist/[path]/route.ts) instead of being emitted to
// public/sw.js by webpack. withSerwist() itself just whitelists esbuild as
// a server external package; the actual driver-only wiring lives in that
// route handler and in app/driver/layout.tsx's <SerwistProvider>.
export default withSerwist(nextConfig);
