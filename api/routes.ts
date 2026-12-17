// POST /api/routes → origin and destination by callsign (adsb.lol, then adsbdb; see _lib/routes.ts).

import { json } from "./_lib/http.js";
import { RouteLookup, type PlaneQuery } from "./_lib/routes.js";

const MAX_PLANES = 25;
const lookup = new RouteLookup();

export async function POST(request: Request): Promise<Response> {
  let planes: unknown;
  try {
    planes = ((await request.json()) as { planes?: unknown }).planes;
  } catch {
    return json({ error: "Send JSON like { planes: [{ callsign, lat, lng }] }" }, { status: 400 });
  }
  if (!Array.isArray(planes) || planes.length === 0 || planes.length > MAX_PLANES) {
    return json({ error: `Send 1 to ${MAX_PLANES} planes` }, { status: 400 });
  }
  const clean: PlaneQuery[] = planes
    .map((p) => p as { callsign?: unknown; lat?: unknown; lng?: unknown })
    .filter((p) => typeof p.callsign === "string" && /^[A-Z0-9]{2,10}$/i.test(p.callsign.trim()) && typeof p.lat === "number" && typeof p.lng === "number")
    .map((p) => ({ callsign: (p.callsign as string).trim().toUpperCase(), lat: p.lat as number, lng: p.lng as number }));
  if (!clean.length) return json([]);
  return json(await lookup.lookup(clean));
}
