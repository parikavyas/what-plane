import { describe, expect, it } from "vitest";
import { onRoute, RouteLookup } from "./routes";

const BLR = { lat: 13.1979, lon: 77.7063 };
const BOM = { lat: 19.0887, lon: 72.8679 };
const LHR = { lat: 51.47, lon: -0.4543 };

describe("onRoute", () => {
  it("accepts a plane between the airports or just past one end", () => {
    expect(onRoute(16, 75.3, BLR, BOM)).toBe(true);
    expect(onRoute(12.97, 77.64, BLR, BOM)).toBe(true); // over the city, just after take-off
  });
  it("rejects a plane far off the path or the wrong side of the world", () => {
    expect(onRoute(22.65, 88.45, BLR, BOM)).toBe(false); // over Kolkata
    expect(onRoute(12.97, 77.64, LHR, BOM)).toBe(false); // 1,000 km beyond Mumbai
  });
});

const adsbdbReply = (o: [string, number, number], d: [string, number, number]) => ({
  response: {
    flightroute: {
      origin: { iata_code: o[0], icao_code: "X" + o[0], municipality: o[0] + " city", latitude: o[1], longitude: o[2] },
      destination: { iata_code: d[0], icao_code: "X" + d[0], municipality: d[0] + " city", latitude: d[1], longitude: d[2] },
    },
  },
});

function fakeFetch(routes: Record<string, unknown>, calls: string[] = []): typeof fetch {
  return (async (input: RequestInfo | URL) => {
    const url = String(input);
    calls.push(url);
    if (url.includes("adsb.lol")) return new Response("", { status: 201 }); // what it does now
    const cs = url.split("/").pop()!;
    return routes[cs]
      ? new Response(JSON.stringify(routes[cs]), { status: 200 })
      : new Response(JSON.stringify({ response: "unknown callsign" }), { status: 404 });
  }) as typeof fetch;
}

describe("RouteLookup", () => {
  it("falls back to adsbdb when adsb.lol answers with nothing, keeping only routes that fit", async () => {
    const lookup = new RouteLookup(
      fakeFetch({
        IGO512: adsbdbReply(["BLR", BLR.lat, BLR.lon], ["BOM", BOM.lat, BOM.lon]),
        IGO999: adsbdbReply(["CCU", 22.65, 88.45], ["VTZ", 17.72, 83.22]),
      }),
    );
    const got = await lookup.lookup([
      { callsign: "IGO512", lat: 13.3, lng: 77.5 },
      { callsign: "IGO999", lat: 13.3, lng: 77.5 },
      { callsign: "NOPE1", lat: 13.3, lng: 77.5 },
    ]);
    expect(got).toEqual([
      {
        callsign: "IGO512",
        plausible: true,
        _airports: [
          { iata: "BLR", icao: "XBLR", location: "BLR city", name: null },
          { iata: "BOM", icao: "XBOM", location: "BOM city", name: null },
        ],
      },
    ]);
  });

  it("asks adsbdb about each callsign only once while it's cached", async () => {
    const calls: string[] = [];
    const lookup = new RouteLookup(fakeFetch({}, calls));
    await lookup.lookup([{ callsign: "NOPE1", lat: 0, lng: 0 }]);
    await lookup.lookup([{ callsign: "NOPE1", lat: 0, lng: 0 }]);
    expect(calls.filter((c) => c.includes("adsbdb"))).toHaveLength(1);
  });
});
