// Harbour Taxi brand mark: a location pin whose "head" doubles as a taxi
// roof light (a rounded light-bar with a bright centre divider). The
// canonical geometry lives in components/driver/HarbourTaxiLogo.tsx (plain
// JSX) and is duplicated in scripts/generate-driver-icons.mjs to rasterize
// the PWA icon PNGs — both must stay in sync if the mark ever changes.
export const LOGO_VIEWBOX = "0 0 100 100";

export const LOGO_COLORS = {
  pin: "#10b981", // emerald-500
  bar: "#047857", // emerald-700 — recessed "light box" cutout
  glow: "#6ee7b7", // emerald-300 — bright centre divider
};
