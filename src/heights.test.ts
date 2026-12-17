import { describe, expect, it } from "vitest";
import { heightY, shortAltitude, TOP_FT } from "./heights";

describe("heightY", () => {
  it("puts the ground at the bottom and the top altitude at the top", () => {
    expect(heightY(0, 170)).toBe(156);
    expect(heightY(TOP_FT, 170)).toBe(8);
  });
  it("puts higher planes higher up the view", () => {
    expect(heightY(30_000, 170)).toBeLessThan(heightY(10_000, 170));
  });
  it("keeps out-of-range altitudes inside the view", () => {
    expect(heightY(60_000, 170)).toBe(8);
    expect(heightY(-200, 170)).toBe(156);
  });
});

describe("shortAltitude", () => {
  it("rounds to the nearest hundred feet", () => expect(shortAltitude(12_345)).toBe("12,300 ft"));
});
