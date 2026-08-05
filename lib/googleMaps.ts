"use client";

// Minimal, dependency-free Google Maps JS API loader — injects the script
// once per page and caches the loading promise, so multiple components
// mounting/unmounting (e.g. driver map re-rendering across job states)
// never request the script twice or race on `window.google`.
let loadPromise: Promise<typeof google> | null = null;

export function loadGoogleMaps(apiKey: string): Promise<typeof google> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Google Maps can only load in the browser"));
  }
  if (window.google?.maps) {
    return Promise.resolve(window.google);
  }
  if (loadPromise) return loadPromise;

  loadPromise = new Promise((resolve, reject) => {
    const existing = document.getElementById("google-maps-js-sdk");
    if (existing) {
      existing.addEventListener("load", () => resolve(window.google));
      existing.addEventListener("error", () => reject(new Error("Google Maps script failed to load")));
      return;
    }

    const script = document.createElement("script");
    script.id = "google-maps-js-sdk";
    // The classic direct script tag — still fully supported by Google,
    // and populates google.maps.Map/Marker/DirectionsService etc.
    // synchronously on load, unlike the newer importLibrary() bootstrap
    // (which needs its own special inline loader snippet, not just a
    // `loading=async` query param on this URL).
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&v=weekly`;
    script.async = true;
    script.onload = () => {
      if (window.google?.maps?.Map) resolve(window.google);
      else reject(new Error("Google Maps loaded but window.google.maps.Map is missing"));
    };
    script.onerror = () => reject(new Error("Google Maps script failed to load (network or API key issue)"));
    document.head.appendChild(script);
  });

  return loadPromise;
}

declare global {
  interface Window {
    google?: typeof google;
  }
}
