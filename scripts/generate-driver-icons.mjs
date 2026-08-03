// Rasterizes the Harbour Taxi logo (see components/driver/HarbourTaxiLogo.tsx
// — this SVG must stay in sync with that component) into every PNG the
// driver PWA needs: the Next.js icon/apple-icon route images, and the
// manifest's 192/512/maskable icons. Re-run whenever the logo changes:
//   node scripts/generate-driver-icons.mjs
import path from "node:path";
import { fileURLToPath } from "node:url";
import { mkdir } from "node:fs/promises";
import sharp from "sharp";

const projectRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

const COLORS = { pin: "#10b981", bar: "#047857", glow: "#6ee7b7" };

// padding: extra transparent/background margin around the mark, as a
// fraction of the canvas (0 = mark fills the frame; used for the maskable
// icon so the mark stays within the OS-cropped "safe zone").
function svgDocument({ background, padding = 0 }) {
  const scale = (100 - padding * 2) / 100;
  return `
<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 100 100">
  ${background ? `<rect width="100" height="100" fill="${background}" />` : ""}
  <g transform="translate(${padding}, ${padding}) scale(${scale})">
    <path d="M50 6 C32 6 18 20 18 38 C18 52 32 70 50 96 C68 70 82 52 82 38 C82 20 68 6 50 6 Z" fill="${COLORS.pin}" />
    <rect x="30" y="24" width="40" height="17" rx="8.5" fill="${COLORS.bar}" />
    <rect x="48.5" y="26" width="3" height="13" rx="1.5" fill="${COLORS.glow}" />
  </g>
</svg>`.trim();
}

async function renderPng(svg, size, outPath) {
  await sharp(Buffer.from(svg)).resize(size, size).png().toFile(outPath);
  console.log(`wrote ${path.relative(projectRoot, outPath)} (${size}x${size})`);
}

async function main() {
  const publicIcons = path.join(projectRoot, "public", "icons");
  const driverApp = path.join(projectRoot, "app", "driver");
  await mkdir(publicIcons, { recursive: true });

  // Transparent-background mark, for the browser-tab favicon and manifest
  // "any" purpose icons — most launchers/tab bars supply their own chrome.
  const transparentSvg = svgDocument({ background: null, padding: 6 });
  await renderPng(transparentSvg, 64, path.join(driverApp, "icon.png"));
  await renderPng(transparentSvg, 192, path.join(publicIcons, "icon-192.png"));
  await renderPng(transparentSvg, 512, path.join(publicIcons, "icon-512.png"));

  // iOS ignores alpha on apple-touch-icon and paints its own background
  // through transparency, so bake in the black brand background.
  const appleSvg = svgDocument({ background: "#000000", padding: 10 });
  await renderPng(appleSvg, 180, path.join(driverApp, "apple-icon.png"));

  // Maskable: OSes crop to their own shape (circle, squircle, ...), so the
  // mark must sit well inside the safe zone — extra padding + opaque
  // background filling the full canvas edge-to-edge.
  const maskableSvg = svgDocument({ background: "#000000", padding: 18 });
  await renderPng(maskableSvg, 512, path.join(publicIcons, "icon-maskable-512.png"));

  console.log("\nDone. Re-run this script if the logo geometry ever changes.");
}

main().catch((err) => {
  console.error("generate-driver-icons failed:", err);
  process.exit(1);
});
