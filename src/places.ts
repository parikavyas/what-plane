// Saved places, such as "Home" in Pune: you can watch the sky over one of them instead
// of where the phone is. They're kept on this device only (localStorage).

import type { Sighting } from "./aircraft";
import { M_PER_NM, type LatLon } from "./geo";

export interface SavedPlace extends LatLon {
  id: string;
  name: string; // what you called it, e.g. "Home"
  area: string | null; // where it is, e.g. "Kothrud, Pune"
}

/** "here" means the phone's own location; anything else is a saved place's id. */
export type Watching = "here" | string;

export const PLACES_KEY = "what-plane:places";
export const WATCHING_KEY = "what-plane:watching";
const MAX_PLACES = 12;

/** Reads the saved list, dropping anything malformed rather than failing. */
export function parsePlaces(saved: string | null): SavedPlace[] {
  if (!saved) return [];
  try {
    const list = JSON.parse(saved) as unknown;
    if (!Array.isArray(list)) return [];
    return list.filter(
      (p): p is SavedPlace =>
        p != null &&
        typeof p.id === "string" &&
        typeof p.name === "string" &&
        Number.isFinite(p.lat) &&
        Number.isFinite(p.lon) &&
        Math.abs(p.lat) <= 90 &&
        Math.abs(p.lon) <= 180,
    );
  } catch {
    return [];
  }
}

export function addPlace(list: SavedPlace[], place: Omit<SavedPlace, "id">, id: string): SavedPlace[] {
  const name = place.name.trim() || "My place";
  return [...list, { ...place, name, id }].slice(-MAX_PLACES);
}

export function removePlace(list: SavedPlace[], id: string): SavedPlace[] {
  return list.filter((p) => p.id !== id);
}

/** What to watch at start: the saved choice if that place still exists, else your own location. */
export function savedWatching(saved: string | null, list: SavedPlace[]): Watching {
  return saved && list.some((p) => p.id === saved) ? saved : "here";
}

export interface PassOver {
  minutes: number; // until it's closest
  closestKm: number; // how near it comes to the centre
}

const KT_TO_M_PER_MIN = M_PER_NM / 60;

/**
 * Whether a plane is on course to pass over the centre: it is heading towards it, will
 * come within `withinKm` on its current track, and gets there inside `maxMinutes`.
 * Flat-earth maths, which is fine over the 80 km the map covers.
 */
export function passOver(
  s: Pick<Sighting, "distanceNm" | "bearingDeg" | "trackDeg" | "speedKt">,
  withinKm = 3,
  maxMinutes = 30,
): PassOver | null {
  if (s.trackDeg == null || s.speedKt == null || s.speedKt < 60) return null;
  const d = s.distanceNm * M_PER_NM;
  // Angle between the plane's track and the line from the plane back to the centre.
  const toCentre = (s.bearingDeg + 180) % 360;
  const off = ((s.trackDeg - toCentre) * Math.PI) / 180;
  const along = d * Math.cos(off); // metres still to fly before it's closest
  const across = Math.abs(d * Math.sin(off)); // how far to one side it passes
  if (across > withinKm * 1000) return null;
  if (along <= 0) return d <= withinKm * 1000 ? { minutes: 0, closestKm: d / 1000 } : null;
  const minutes = along / (s.speedKt * KT_TO_M_PER_MIN);
  if (minutes > maxMinutes) return null;
  return { minutes: Math.round(minutes), closestKm: across / 1000 };
}

/** Plain words for a pass, e.g. "Overhead now" or "Over Home in 4 min". */
export function passWords(p: PassOver, placeName: string | null): string {
  const over = placeName ? `Over ${placeName}` : "Overhead";
  return p.minutes <= 0 ? `${over} now` : `${over} in ${p.minutes} min`;
}
