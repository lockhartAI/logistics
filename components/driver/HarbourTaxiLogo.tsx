import { LOGO_COLORS, LOGO_VIEWBOX } from "@/lib/driver/logo";

interface HarbourTaxiLogoProps {
  size?: number;
  className?: string;
  pin?: string;
  bar?: string;
  glow?: string;
}

export function HarbourTaxiLogo({
  size = 32,
  className = "",
  pin = LOGO_COLORS.pin,
  bar = LOGO_COLORS.bar,
  glow = LOGO_COLORS.glow,
}: HarbourTaxiLogoProps) {
  return (
    <svg width={size} height={size} viewBox={LOGO_VIEWBOX} className={className} role="img" aria-label="Harbour Taxi">
      <path
        d="M50 6 C32 6 18 20 18 38 C18 52 32 70 50 96 C68 70 82 52 82 38 C82 20 68 6 50 6 Z"
        fill={pin}
      />
      <rect x="30" y="24" width="40" height="17" rx="8.5" fill={bar} />
      <rect x="48.5" y="26" width="3" height="13" rx="1.5" fill={glow} />
    </svg>
  );
}
