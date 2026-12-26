import { describe, expect, it } from "vitest";
import { addPlace, parsePlaces, passOver, passWords, removePlace, savedWatching } from "./places";

const home = { id: "a", name: "Home", area: "Kothrud, Pune", lat: 18.5074, lon: 73.8077 };

describe("saved places", () => {
  it("reads back what was saved and drops junk", () => {
    expect(parsePlaces(JSON.stringify([home, { id: "b", name: "Bad", lat: 200, lon: 0 }, null]))).toEqual([home]);
    expect(parsePlaces("not json")).toEqual([]);
    expect(parsePlaces(null)).toEqual([]);
  });

  it("adds and removes places, naming a blank one", () => {
    const list = addPlace([home], { name: "  ", area: null, lat: 1, lon: 2 }, "b");
    expect(list.map((p) => p.name)).toEqual(["Home", "My place"]);
    expect(removePlace(list, "a").map((p) => p.id)).toEqual(["b"]);
  });

  it("goes back to your own location when the watched place was removed", () => {
    expect(savedWatching("a", [home])).toBe("a");
    expect(savedWatching("gone", [home])).toBe("here");
    expect(savedWatching(null, [home])).toBe("here");
  });
});

describe("passOver", () => {
  // A plane 20 km due east of the centre (bearing 90 from the centre).
  const east = { distanceNm: 20_000 / 1852, bearingDeg: 90, speedKt: 240 }; // 240 kt ≈ 7.4 km/min

  it("spots a plane flying straight at the centre", () => {
    const p = passOver({ ...east, trackDeg: 270 });
    expect(p?.minutes).toBe(3);
    expect(p?.closestKm).toBeCloseTo(0, 5);
    expect(passWords(p!, "Home")).toBe("Over Home in 3 min");
  });

  it("ignores planes flying away or passing well to one side", () => {
    expect(passOver({ ...east, trackDeg: 90 })).toBeNull();
    expect(passOver({ ...east, trackDeg: 300 })).toBeNull(); // misses by about 10 km
  });

  it("calls a plane already over the centre overhead now", () => {
    const p = passOver({ distanceNm: 1, bearingDeg: 0, trackDeg: 0, speedKt: 300 });
    expect(passWords(p!, null)).toBe("Overhead now");
  });
});
