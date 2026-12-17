// Origin and destination by callsign. adsbdb.com answers one callsign at a time with both
// airports and their positions; adsb.lol's bulk routeset is asked first because it checks the
// route against the plane's position, but since late 2026 it often answers with an empty body.
// adsbdb's routes aren't checked, so we check them ourselves: the plane has to be near the
// great-circle path between the two airports, or the route is probably out of date.

import { fetchWithTimeout, USER_AGENT } from "./http.js";

export interface PlaneQuery {
  callsign: string;
  lat: number;
  lng: number;
}

/** The routeset shape the app already reads: `_airports` lists origin first, destination last. */
export interface RouteAnswer {
  callsign: string;
  plausible: boolean;
  _airports: { iata: string | null; icao: string | null; location: string | null; name: string | null }[];
}

interface AdsbdbAirport {
  iata_code?: string;
  icao_code?: string;
  municipality?: string;
  name?: string;
  latitude?: number;
  longitude?: number;
}

interface Leg {
  origin: AdsbdbAirport;
  destination: AdsbdbAirport;
}

const R_KM = 6371;
const rad = (d: number) => (d * Math.PI) / 180;

function distKm(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const h = Math.sin(rad(bLat - aLat) / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(rad(bLon - aLon) / 2) ** 2;
  return 2 * R_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

function bearing(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const y = Math.sin(rad(bLon - aLon)) * Math.cos(rad(bLat));
  const x = Math.cos(rad(aLat)) * Math.sin(rad(bLat)) - Math.sin(rad(aLat)) * Math.cos(rad(bLat)) * Math.cos(rad(bLon - aLon));
  return Math.atan2(y, x);
}

/**
 * True when a plane at (lat, lon) could be flying from `from` to `to`: within 100 km of the
 * great-circle path (or a tenth of the route's length, for long routes that wander more) and
 * not far beyond either end.
 */
export function onRoute(lat: number, lon: number, from: { lat: number; lon: number }, to: { lat: number; lon: number }): boolean {
  const total = distKm(from.lat, from.lon, to.lat, to.lon);
  const d13 = distKm(from.lat, from.lon, lat, lon) / R_KM;
  const t13 = bearing(from.lat, from.lon, lat, lon);
  const t12 = bearing(from.lat, from.lon, to.lat, to.lon);
  const crossKm = Math.abs(Math.asin(Math.sin(d13) * Math.sin(t13 - t12)) * R_KM);
  const alongKm = Math.acos(Math.min(1, Math.max(-1, Math.cos(d13) / Math.cos(crossKm / R_KM)))) * R_KM * Math.sign(Math.cos(t13 - t12));
  const slack = Math.max(100, total * 0.1);
  return crossKm <= slack && alongKm >= -slack && alongKm <= total + slack;
}

const airport = (a: AdsbdbAirport) => ({
  iata: a.iata_code || null,
  icao: a.icao_code || null,
  location: a.municipality || null,
  name: a.name || null,
});

const HIT_TTL_MS = 6 * 60 * 60_000;
const MISS_TTL_MS = 60 * 60_000;

export class RouteLookup {
  // Lives as long as the function instance stays warm, so repeat callsigns cost nothing.
  private cache = new Map<string, { leg: Leg | null; at: number }>();

  constructor(
    private fetchImpl: typeof fetch = (...a) => fetch(...a),
    private now: () => number = Date.now,
  ) {}

  async lookup(planes: PlaneQuery[]): Promise<RouteAnswer[]> {
    const fromAdsbLol = await this.adsbLol(planes);
    const found = new Map(fromAdsbLol.filter((r) => r.plausible && r._airports.length >= 2).map((r) => [r.callsign, r]));
    const rest = planes.filter((p) => !found.has(p.callsign));
    for (let i = 0; i < rest.length; i += 8) {
      const batch = rest.slice(i, i + 8);
      const answers = await Promise.all(batch.map((p) => this.adsbdb(p)));
      for (const a of answers) if (a) found.set(a.callsign, a);
    }
    return [...found.values()];
  }

  /** adsb.lol's bulk lookup. Any failure, including an empty reply, just means "ask adsbdb". */
  private async adsbLol(planes: PlaneQuery[]): Promise<RouteAnswer[]> {
    try {
      const res = await fetchWithTimeout(
        "https://api.adsb.lol/api/0/routeset",
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "User-Agent": USER_AGENT },
          body: JSON.stringify({ planes }),
        },
        5000,
        this.fetchImpl,
      );
      const text = res.ok ? await res.text() : "";
      if (!text.trim()) return [];
      const body = JSON.parse(text) as { callsign?: string; plausible?: boolean | number; _airports?: { iata?: string; icao?: string; location?: string; name?: string }[] }[];
      if (!Array.isArray(body)) return [];
      return body
        .filter((r) => typeof r.callsign === "string")
        .map((r) => ({
          callsign: r.callsign!,
          plausible: Boolean(r.plausible),
          _airports: (r._airports ?? []).map((a) => ({ iata: a.iata || null, icao: a.icao || null, location: a.location || null, name: a.name || null })),
        }));
    } catch {
      return [];
    }
  }

  private async adsbdb(p: PlaneQuery): Promise<RouteAnswer | null> {
    const leg = await this.leg(p.callsign);
    if (!leg) return null;
    const o = leg.origin;
    const d = leg.destination;
    const known = [o.latitude, o.longitude, d.latitude, d.longitude].every((n) => typeof n === "number");
    if (!known || !onRoute(p.lat, p.lng, { lat: o.latitude!, lon: o.longitude! }, { lat: d.latitude!, lon: d.longitude! })) return null;
    return { callsign: p.callsign, plausible: true, _airports: [airport(o), airport(d)] };
  }

  private async leg(callsign: string): Promise<Leg | null> {
    const hit = this.cache.get(callsign);
    const now = this.now();
    if (hit && now - hit.at < (hit.leg ? HIT_TTL_MS : MISS_TTL_MS)) return hit.leg;
    try {
      const res = await fetchWithTimeout(
        `https://api.adsbdb.com/v0/callsign/${encodeURIComponent(callsign)}`,
        { headers: { "User-Agent": USER_AGENT } },
        5000,
        this.fetchImpl,
      );
      if (res.status === 404) {
        this.cache.set(callsign, { leg: null, at: now });
        return null;
      }
      if (!res.ok) return null; // busy or down: don't remember, try again next time
      const body = (await res.json()) as { response?: { flightroute?: Leg } | string };
      const route = typeof body.response === "object" ? body.response.flightroute : undefined;
      const leg = route?.origin && route?.destination ? { origin: route.origin, destination: route.destination } : null;
      this.cache.set(callsign, { leg, at: now });
      return leg;
    } catch {
      return null;
    }
  }
}
