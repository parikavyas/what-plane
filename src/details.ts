// Small pure helpers behind the Nearby list's opened rows and the radius picker.

import type { Sighting } from "./aircraft";
import { compassPoint } from "./geo";

export const RADII_KM = [20, 40, 60, 80];
const KT_TO_KMH = 1.852;

/** The radius saved from last time, or 20 km if there's none or it isn't one we offer. */
export function savedRadius(saved: string | null): number {
  const km = Number(saved);
  return RADII_KM.includes(km) ? km : RADII_KM[0];
}

export interface FlightWords {
  speed: string;
  look: string;
  doing: string;
}

export function describeFlight(s: Pick<Sighting, "speedKt" | "bearingDeg" | "elevationDeg" | "verticalRateFpm" | "altitudeFt">): FlightWords {
  const rate = s.verticalRateFpm;
  const doing =
    rate != null && rate >= 300
      ? "Climbing"
      : rate != null && rate <= -300
        ? "Descending"
        : s.altitudeFt >= 20_000
          ? "Cruising"
          : "Flying level";
  return {
    speed: s.speedKt == null ? "?" : `${Math.round(s.speedKt * KT_TO_KMH)} km/h`,
    look: `${compassPoint(s.bearingDeg)} ${Math.round(s.elevationDeg)}°`,
    doing,
  };
}

export interface Progress {
  fraction: number;
  text: string;
}

/** How far along a flight is, from its take-off and landing times. Null without both. */
export function flightProgress(takeOff: string | null, landing: string | null, now: number): Progress | null {
  if (!takeOff || !landing) return null;
  const off = Date.parse(takeOff);
  const land = Date.parse(landing);
  if (!Number.isFinite(off) || !Number.isFinite(land) || land <= off) return null;
  const fraction = Math.min(1, Math.max(0, (now - off) / (land - off)));
  const mins = Math.round((land - now) / 60_000);
  let text: string;
  if (now < off) text = "Not taken off yet";
  else if (mins <= 0) text = "Landing now";
  else if (mins < 60) text = `Lands in ${mins} min`;
  else text = `${Math.floor(mins / 60)} h ${String(mins % 60).padStart(2, "0")} min to go`;
  return { fraction, text };
}
