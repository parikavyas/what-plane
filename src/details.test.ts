import { describe, expect, it } from "vitest";
import { describeFlight, flightProgress, savedRadius } from "./details";

describe("savedRadius", () => {
  it("keeps a radius we offer", () => expect(savedRadius("60")).toBe(60));
  it("falls back to 20 km for anything else", () => {
    expect(savedRadius(null)).toBe(20);
    expect(savedRadius("35")).toBe(20);
    expect(savedRadius("nonsense")).toBe(20);
  });
});

describe("describeFlight", () => {
  const base = { speedKt: 450, bearingDeg: 45, elevationDeg: 33.6, verticalRateFpm: 0, altitudeFt: 35_000 };
  it("turns knots into km/h and says where to look", () => {
    expect(describeFlight(base)).toEqual({ speed: "833 km/h", look: "NE 34°", doing: "Cruising" });
  });
  it("says climbing or descending from the vertical rate", () => {
    expect(describeFlight({ ...base, verticalRateFpm: 1500 }).doing).toBe("Climbing");
    expect(describeFlight({ ...base, verticalRateFpm: -900 }).doing).toBe("Descending");
    expect(describeFlight({ ...base, altitudeFt: 6000 }).doing).toBe("Flying level");
  });
  it("copes with no speed", () => expect(describeFlight({ ...base, speedKt: null }).speed).toBe("?"));
});

describe("flightProgress", () => {
  const off = "2026-12-17T10:00:00Z";
  const land = "2026-12-17T12:00:00Z";
  const at = (iso: string) => Date.parse(iso);
  it("is the share of the flight time gone by", () => {
    expect(flightProgress(off, land, at("2026-12-17T10:30:00Z"))).toEqual({ fraction: 0.25, text: "1 h 30 min to go" });
  });
  it("counts minutes near the end", () => {
    expect(flightProgress(off, land, at("2026-12-17T11:52:00Z"))?.text).toBe("Lands in 8 min");
  });
  it("stays between 0 and 1", () => {
    expect(flightProgress(off, land, at("2026-12-17T09:00:00Z"))).toEqual({ fraction: 0, text: "Not taken off yet" });
    expect(flightProgress(off, land, at("2026-12-17T12:10:00Z"))).toEqual({ fraction: 1, text: "Landing now" });
  });
  it("needs both times", () => {
    expect(flightProgress(null, land, 0)).toBeNull();
    expect(flightProgress(land, off, 0)).toBeNull();
  });
});
