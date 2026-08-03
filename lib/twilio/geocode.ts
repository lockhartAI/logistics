// Geocoding for spoken pickup/destination addresses. Pairs with the
// existing OSRM-based routing in components/LeafletDashboardMap.tsx —
// Nominatim is OSRM's own sibling project in the OpenStreetMap stack, so
// this reuses the existing map data source rather than introducing a new
// mapping provider or API key.

export interface GeocodeResult {
  lat: number;
  lng: number;
  label: string;
  suburb: string | null;
}

// Loose bounding box around Hobart / Kingston / Rosny Park / Glenorchy /
// Cambridge (southern Tasmania), biasing results toward the operating area
// without excluding a caller who names somewhere just outside it.
const TAS_VIEWBOX = "146.95,-42.55,147.75,-43.05";

export async function geocodeAddress(text: string): Promise<GeocodeResult | null> {
  const query = `${text}, Tasmania, Australia`;
  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("q", query);
  url.searchParams.set("limit", "1");
  url.searchParams.set("addressdetails", "1");
  url.searchParams.set("countrycodes", "au");
  url.searchParams.set("viewbox", TAS_VIEWBOX);
  url.searchParams.set("bounded", "1");

  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "HarbourCityCabs-Dispatch/1.0" },
    });
    if (!res.ok) return null;
    const json = await res.json();
    const hit = Array.isArray(json) ? json[0] : null;
    if (!hit) return null;

    const address = hit.address ?? {};
    const suburb: string | null =
      address.suburb ?? address.city_district ?? address.town ?? address.village ?? address.municipality ?? null;

    const lat = Number(hit.lat);
    const lng = Number(hit.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

    return { lat, lng, label: hit.display_name ?? text, suburb };
  } catch {
    return null;
  }
}
