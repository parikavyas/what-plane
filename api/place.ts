// GET /api/place?lat=..&lon=.. → { name } such as "Hounslow, London", from OpenStreetMap's Nominatim.
// GET /api/place?q=Kothrud%20Pune → { results: [{ name, detail, lat, lon }] }, for saving a place by name.

import { fetchWithTimeout, json, parsePoint, USER_AGENT } from "./_lib/http.js";

interface NominatimAddress {
  suburb?: string;
  neighbourhood?: string;
  village?: string;
  town?: string;
  city?: string;
  county?: string;
  state?: string;
  country?: string;
}

export function placeName(a: NominatimAddress): string | null {
  // Most specific name first, then the next wider one that's different from it.
  const names = [a.suburb ?? a.neighbourhood, a.village, a.town, a.city, a.county, a.state, a.country].filter(
    (p, i, all): p is string => Boolean(p) && all.indexOf(p) === i,
  );
  return names.length ? names.slice(0, 2).join(", ") : null;
}

export interface PlaceResult {
  name: string; // short, e.g. "Kothrud, Pune"
  detail: string; // Nominatim's full line, to tell look-alikes apart
  lat: number;
  lon: number;
}

interface NominatimHit {
  lat?: string;
  lon?: string;
  name?: string;
  display_name?: string;
  address?: NominatimAddress;
}

export function toResults(hits: NominatimHit[]): PlaceResult[] {
  const out: PlaceResult[] = [];
  for (const h of hits) {
    const lat = Number(h.lat);
    const lon = Number(h.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const name = placeName(h.address ?? {}) ?? h.name ?? h.display_name;
    if (!name) continue;
    out.push({ name, detail: h.display_name ?? name, lat, lon });
  }
  return out;
}

async function search(q: string): Promise<Response> {
  try {
    const res = await fetchWithTimeout(
      `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=5&q=${encodeURIComponent(q)}`,
      { headers: { "User-Agent": USER_AGENT, "Accept-Language": "en" } },
    );
    if (!res.ok) return json({ results: [] }, { status: 502 });
    return json({ results: toResults((await res.json()) as NominatimHit[]) }, { cacheSeconds: 86_400 });
  } catch {
    return json({ results: [] }, { status: 502 });
  }
}

export async function GET(request: Request): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const q = params.get("q")?.trim();
  if (q) return q.length > 200 ? json({ error: "Search is too long" }, { status: 400 }) : search(q);
  const point = parsePoint(params);
  if (!point) return json({ error: "Pass lat and lon" }, { status: 400 });
  try {
    const res = await fetchWithTimeout(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=14&lat=${point.lat}&lon=${point.lon}`,
      { headers: { "User-Agent": USER_AGENT, "Accept-Language": "en" } },
    );
    if (!res.ok) return json({ name: null }, { status: 502 });
    const body = (await res.json()) as { address?: NominatimAddress };
    // Places don't move: let the CDN keep each answer for a day, per Nominatim's usage policy.
    return json({ name: placeName(body.address ?? {}) }, { cacheSeconds: 86_400 });
  } catch {
    return json({ name: null }, { status: 502 });
  }
}
