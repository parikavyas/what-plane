import { describe, expect, it } from "vitest";
import { placeName, toResults } from "../place";
import { parsePoint } from "./http";

describe("parsePoint", () => {
  it("snaps to two decimals", () => {
    expect(parsePoint(new URLSearchParams("lat=51.4712&lon=-0.4549"))).toEqual({ lat: 51.47, lon: -0.45 });
  });

  it("rejects missing or impossible positions", () => {
    expect(parsePoint(new URLSearchParams("lat=51"))).toBeNull();
    expect(parsePoint(new URLSearchParams("lat=95&lon=0"))).toBeNull();
    expect(parsePoint(new URLSearchParams("lat=abc&lon=0"))).toBeNull();
  });
});

describe("placeName", () => {
  it("joins the neighbourhood and the city", () => {
    expect(placeName({ suburb: "Hounslow", city: "London", country: "United Kingdom" })).toBe("Hounslow, London");
  });

  it("doesn't repeat a town that is also the wider area", () => {
    expect(placeName({ town: "Staines", county: "Surrey" })).toBe("Staines, Surrey");
    expect(placeName({ city: "Paris" })).toBe("Paris");
  });
});

describe("toResults", () => {
  it("keeps a short name and the full line for each search hit", () => {
    expect(
      toResults([
        { lat: "18.5074", lon: "73.8077", display_name: "Kothrud, Pune City, Pune, Maharashtra, India", address: { suburb: "Kothrud", city: "Pune", state: "Maharashtra" } },
        { lat: "nope", lon: "1", display_name: "Broken" },
      ]),
    ).toEqual([{ name: "Kothrud, Pune", detail: "Kothrud, Pune City, Pune, Maharashtra, India", lat: 18.5074, lon: 73.8077 }]);
  });
});
