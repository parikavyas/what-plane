import { toSightings, type Sighting } from "./aircraft";
import { compassSupported, startCompass } from "./compass";
import { fetchAircraft } from "./feed";
import { clockTime, FlightTimesCache, type Airport as TimesAirport, type FlightTimes } from "./flights";
import { compassPoint, M_PER_NM, type LatLon } from "./geo";
import { renderHeights } from "./heights";
import { apiUrl } from "./api";
import { setupInstall } from "./install";
import { canStartWithoutTap, locationSupported, watchLocation } from "./location";
import { SkyMap } from "./map";
import { describeFlight, flightProgress, RADII_KM, savedRadius } from "./details";
import { RouteCache, type Airport as RouteAirport } from "./routes";
import {
  addPlace,
  parsePlaces,
  passOver,
  passWords,
  PLACES_KEY,
  removePlace,
  savedWatching,
  WATCHING_KEY,
  type SavedPlace,
  type Watching,
} from "./places";

const REFRESH_MS = 10_000;
const MAX_SHOWN = 25;
const RADIUS_KEY = "what-plane:radius-km";

const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel)!;
const placeEl = $("#place");
const coordsEl = $("#coords");
const facingBtn = $<HTMLButtonElement>("#facing");
const clockEl = $("#clock");
const dateEl = $("#date");
const locateBtn = $<HTMLButtonElement>("#locate");
const heightsPanel = $("#heights-panel");
const heightsEl = $("#heights");
const mapPanel = $("#map-panel");
const statusEl = $("#status");
const nearbyEl = $("#nearby");
const countEl = $("#count");
const listEl = $("#list");
const radiusBtns = [...document.querySelectorAll<HTMLButtonElement>(".seg button")];

// `viewer` is the centre of the sky we're showing: your own location ("here") or a saved place.
let viewer: LatLon | null = null;
let gps: LatLon | null = null;
let centreOf: Watching | null = null; // which of the two `viewer` currently is
let gpsStarted = false;
let places = parsePlaces(localStorage.getItem(PLACES_KEY));
let watching: Watching = savedWatching(localStorage.getItem(WATCHING_KEY), places);
let timer: number | undefined;
let shown: Sighting[] = [];
let skyMap: SkyMap | null = null;
let heading: number | null = null;
let placeFor = "";
let radiusKm = savedRadius(localStorage.getItem(RADIUS_KEY));
let picked: string | null = null;
const routes = new RouteCache();
const times = new FlightTimesCache();

const queryNm = () => Math.ceil((radiusKm * 1000) / M_PER_NM);

function tickClock() {
  const now = new Date();
  clockEl.textContent = now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  dateEl.textContent = now.toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" });
}
tickClock();
setInterval(tickClock, 15_000);

// ---- Radius picker ----

function showRadius() {
  for (const b of radiusBtns) b.setAttribute("aria-pressed", String(Number(b.dataset.km) === radiusKm));
}
showRadius();
for (const b of radiusBtns) {
  b.addEventListener("click", () => {
    const km = Number(b.dataset.km);
    if (!RADII_KM.includes(km) || km === radiusKm) return;
    radiusKm = km;
    localStorage.setItem(RADIUS_KEY, String(km));
    showRadius();
    skyMap?.setRadius(km * 1000);
    // Show what we already have inside the new circle at once, then ask the feed for the rest.
    shown = shown.filter((s) => s.distanceNm * M_PER_NM <= km * 1000);
    render();
    void refresh();
  });
}

// ---- Where you are ----

const watchedPlace = (): SavedPlace | null => places.find((p) => p.id === watching) ?? null;

function coordsText(at: LatLon): string {
  const ns = at.lat >= 0 ? "N" : "S";
  const ew = at.lon >= 0 ? "E" : "W";
  return `${Math.abs(at.lat).toFixed(4)}° ${ns}, ${Math.abs(at.lon).toFixed(4)}° ${ew}`;
}

function showViewer(at: LatLon) {
  const place = watchedPlace();
  if (place) {
    placeEl.textContent = place.name;
    coordsEl.textContent = place.area ? `${place.area} · ${coordsText(at)}` : coordsText(at);
    return;
  }
  coordsEl.textContent = coordsText(at);
  void loadPlace(at);
}

async function loadPlace(at: LatLon) {
  const key = `${at.lat.toFixed(2)},${at.lon.toFixed(2)}`;
  if (key === placeFor) return;
  placeFor = key;
  try {
    const res = await fetch(apiUrl(`/api/place?lat=${at.lat.toFixed(2)}&lon=${at.lon.toFixed(2)}`));
    const body = (await res.json()) as { name?: string | null };
    // You may have switched to a saved place while this was on its way.
    if (body.name && watching === "here") placeEl.textContent = body.name;
  } catch {
    // The coordinates are still shown; the place name is a nicety.
  }
}

// ---- Saved places ----

const chipsEl = $("#place-chips");
const dialog = $<HTMLDialogElement>("#places-dialog");
const savedListEl = $("#saved-list");
const nameInput = $<HTMLInputElement>("#place-name");
const searchForm = $<HTMLFormElement>("#place-search");
const queryInput = $<HTMLInputElement>("#place-q");
const placeMsg = $("#place-msg");
const resultsEl = $("#place-results");
const saveHereBtn = $<HTMLButtonElement>("#place-here");

function chip(label: string, pressed: boolean | null, onClick: () => void, cls = ""): HTMLButtonElement {
  const b = el("button", `chip ${cls}`.trim());
  b.type = "button";
  if (pressed != null) b.setAttribute("aria-pressed", String(pressed));
  b.textContent = label;
  b.addEventListener("click", onClick);
  return b;
}

function drawChips() {
  const here = chip("Near me", watching === "here", () => watchPlace("here"));
  here.prepend(el("span", "pin"));
  chipsEl.replaceChildren(
    here,
    ...places.map((p) => chip(p.name, watching === p.id, () => watchPlace(p.id))),
    chip(places.length ? "Edit places" : "+ Add a place, like home", null, openPlaces, "add"),
  );
}

function savePlaces() {
  localStorage.setItem(PLACES_KEY, JSON.stringify(places));
}

/** Switches whose sky we watch: your own location, or a saved place. */
function watchPlace(next: Watching) {
  watching = next;
  localStorage.setItem(WATCHING_KEY, next);
  drawChips();
  const place = watchedPlace();
  if (place) {
    useViewer({ lat: place.lat, lon: place.lon });
    return;
  }
  placeFor = "";
  placeEl.textContent = "What plane is that?";
  if (gps) useViewer(gps);
  else start();
}

function drawSavedList() {
  savedListEl.replaceChildren(
    ...places.map((p) => {
      const li = el("li");
      const text = el("span", "text");
      text.append(el("span", "fn", p.name), el("span", "sub", p.area ?? coordsText(p)));
      const remove = el("button", "link", "Remove");
      remove.type = "button";
      remove.setAttribute("aria-label", `Remove ${p.name}`);
      remove.addEventListener("click", () => {
        places = removePlace(places, p.id);
        savePlaces();
        drawSavedList();
        if (watching === p.id) watchPlace("here");
        else drawChips();
      });
      li.append(text, remove);
      return li;
    }),
  );
}

function openPlaces() {
  drawSavedList();
  nameInput.value = places.some((p) => p.name.toLowerCase() === "home") ? "" : "Home";
  resultsEl.replaceChildren();
  placeMsg.textContent = "";
  saveHereBtn.hidden = !gps;
  dialog.showModal();
}

function savePlace(at: LatLon, area: string | null) {
  const id = `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  places = addPlace(places, { name: nameInput.value, area, lat: at.lat, lon: at.lon }, id);
  savePlaces();
  dialog.close();
  watchPlace(id);
}

searchForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const q = queryInput.value.trim();
  if (!q) return;
  placeMsg.textContent = "Searching…";
  resultsEl.replaceChildren();
  try {
    const res = await fetch(apiUrl(`/api/place?q=${encodeURIComponent(q)}`));
    const body = (await res.json()) as { results?: { name: string; detail: string; lat: number; lon: number }[] };
    const results = body.results ?? [];
    placeMsg.textContent = results.length ? "Tap the right one to save it." : "Nothing found. Try adding the city, like “Baner, Pune”.";
    resultsEl.replaceChildren(
      ...results.map((r) => {
        const li = el("li");
        const b = el("button");
        b.type = "button";
        b.append(el("span", "fn", r.name), el("span", "sub", r.detail));
        b.addEventListener("click", () => savePlace(r, r.name));
        li.append(b);
        return li;
      }),
    );
  } catch {
    placeMsg.textContent = "Couldn't search right now. Check your connection and try again.";
  }
});

saveHereBtn.addEventListener("click", () => gps && savePlace(gps, placeFor ? placeEl.textContent : null));
$("#places-close").addEventListener("click", () => dialog.close());
dialog.addEventListener("click", (e) => e.target === dialog && dialog.close());

function showHeading() {
  // Which way you're facing only means something when we're showing the sky around you.
  facingBtn.hidden = watching !== "here";
  skyMap?.setHeading(watching === "here" ? heading : null);
  if (heading == null) return;
  facingBtn.textContent = `Facing ${compassPoint(heading)} ${Math.round(heading)}°`;
  facingBtn.disabled = true;
}

facingBtn.addEventListener("click", async () => {
  const ok = await startCompass((deg) => {
    heading = deg;
    showHeading();
  });
  if (!ok) {
    facingBtn.textContent = "Compass not allowed";
    facingBtn.disabled = true;
    return;
  }
  setTimeout(() => {
    if (heading == null) {
      facingBtn.textContent = "No compass on this device";
      facingBtn.disabled = true;
    }
  }, 3000);
});

// ---- The Nearby list ----

const name = (s: Sighting) => s.callsign ?? s.registration ?? s.id.toUpperCase();
const fmt = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 0 });
const routeAirport = (a: RouteAirport): TimesAirport => ({ code: a.iata ?? a.icao, city: a.city });

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text != null) e.textContent = text;
  return e;
}

function airportsFor(s: Sighting): { origin: TimesAirport | null; destination: TimesAirport | null; ft: FlightTimes | null } {
  const ft = s.callsign ? times.get(s.callsign) : null;
  const rt = s.callsign ? routes.get(s.callsign) : null;
  return {
    ft,
    origin: ft?.origin ?? (rt ? routeAirport(rt.origin) : null),
    destination: ft?.destination ?? (rt ? routeAirport(rt.destination) : null),
  };
}

function end(a: TimesAirport | null, line: string | null, cls: string) {
  const box = el("div", `end ${cls}`);
  box.append(el("span", "code", a?.code ?? "?"), el("span", "city", a?.city ?? ""));
  if (line) box.append(el("span", "tm", line));
  return box;
}

function stat(label: string, value: string) {
  const box = el("div", "stat");
  box.append(el("span", "k", label), el("span", "v", value));
  return box;
}

function fact(label: string, value: string) {
  const row = el("div", "fact");
  row.append(el("span", "k", label), el("span", "v", value));
  return row;
}

function details(s: Sighting): HTMLElement {
  const box = el("div", "details");
  const { origin, destination, ft } = airportsFor(s);
  const off = clockTime(ft?.takeOff ?? null);
  const land = clockTime(ft?.landing ?? null);

  const route = el("div", "route");
  const arrow = el("span", "arrow", "✈");
  arrow.setAttribute("aria-label", "to");
  route.append(
    end(origin, off ? `${ft?.tookOff === false ? "Leaves" : "Took off"} ${off}` : null, "from"),
    arrow,
    end(destination, land ? `Lands ${land}` : null, "to"),
  );
  box.append(route);

  const progress = flightProgress(ft?.takeOff ?? null, ft?.landing ?? null, Date.now());
  if (progress) {
    const bar = el("div", "bar");
    const fill = el("div", "fill");
    fill.style.width = `${Math.round(progress.fraction * 100)}%`;
    bar.append(fill);
    bar.setAttribute("role", "img");
    bar.setAttribute("aria-label", `${Math.round(progress.fraction * 100)}% of the way`);
    box.append(bar, el("p", "left", progress.text));
  } else if (!origin && !destination) {
    box.append(el("p", "left", "Route not known for this flight."));
  } else if (!ft && times.available) {
    box.append(el("p", "left", "Looking up take-off and landing times…"));
  }

  const d = describeFlight(s);
  const stats = el("div", "stats");
  stats.append(stat("Height", `${fmt(s.altitudeFt)} ft`), stat("Speed", d.speed), stat("Look", d.look));
  box.append(stats);

  const facts = el("div", "facts");
  facts.append(
    fact("Airline", s.airline ?? s.operator ?? "Unknown"),
    fact("Aircraft", s.typeName ?? s.typeCode ?? "Unknown"),
    fact("Doing", d.doing),
    fact("Distance", `${(s.distanceNm * M_PER_NM / 1000).toFixed(1)} km away`),
  );
  if (s.registration) facts.append(fact("Registration", s.registration));
  box.append(facts);
  return box;
}

function row(s: Sighting): HTMLLIElement {
  const open = s.id === picked;
  const li = el("li", open ? "open" : "");
  li.dataset.id = s.id;

  const head = el("button", "row");
  head.type = "button";
  head.setAttribute("aria-expanded", String(open));
  head.addEventListener("click", () => pick(open ? null : s.id));

  const { origin, destination } = airportsFor(s);
  const who = s.airline ?? s.operator ?? s.typeName ?? "Unknown aircraft";
  const where = origin || destination ? `${origin?.code ?? "?"} to ${destination?.code ?? "?"}` : null;
  const text = el("span", "text");
  text.append(el("span", "fn", name(s)), el("span", "sub", where ? `${who} · ${where}` : who));
  const pass = passOver(s);
  if (pass) text.append(el("span", "pass", passWords(pass, watchedPlace()?.name ?? null)));
  head.append(el("span", "dot"), text, el("span", "alt mono", `${fmt(s.altitudeFt)} ft`), chevron());
  li.append(head);
  if (open) li.append(details(s));
  return li;
}

function chevron(): SVGSVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", "chev");
  svg.setAttribute("aria-hidden", "true");
  const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
  p.setAttribute("d", "M6 9l6 6 6-6");
  svg.append(p);
  return svg;
}

function drawHeights() {
  if (!skyMap || !viewer) return;
  const map = skyMap;
  renderHeights(
    heightsEl,
    shown.map((s) => ({
      id: s.id,
      label: name(s),
      altitudeFt: s.altitudeFt,
      x: map.xOf(s.position),
      goingEast: s.trackDeg == null ? true : Math.sin((s.trackDeg * Math.PI) / 180) >= 0,
      picked: s.id === picked,
    })),
    map.xOf(viewer),
    (id) => pick(id, true),
  );
}

function render() {
  if (picked && !shown.some((s) => s.id === picked)) picked = null;
  listEl.replaceChildren(...shown.map(row));
  const of = watchedPlace() ? ` of ${watchedPlace()!.name}` : "";
  countEl.textContent = `${shown.length} plane${shown.length === 1 ? "" : "s"} within ${radiusKm} km${of}`;
  skyMap?.update(shown, picked);
  drawHeights();
}

/** Opens a plane's row (or closes all with null). From the map or heights view, scrolls to it. */
function pick(id: string | null, scroll = false) {
  picked = id;
  render();
  if (!id) return;
  const s = shown.find((x) => x.id === id);
  if (s?.callsign) void times.load([s.callsign]).then((got) => got && render());
  if (scroll) {
    listEl.querySelector(`li[data-id="${CSS.escape(id)}"]`)?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }
}

// ---- Fetching ----

async function refresh() {
  if (!viewer) return;
  const askedKm = radiusKm;
  const askedAt = viewer;
  try {
    const feed = await fetchAircraft(askedAt, queryNm());
    // The radius or place changed while we waited; a newer refresh is coming.
    if (askedKm !== radiusKm || askedAt !== viewer) return;
    shown = toSightings(feed.ac, askedAt)
      .filter((s) => s.distanceNm * M_PER_NM <= radiusKm * 1000)
      .slice(0, MAX_SHOWN);
    render();
    void loadRoutes(shown);
    const updated = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    statusEl.textContent = shown.length
      ? `Updated ${updated}${feed.stale ? " (feeds busy, showing the last answer)" : ""} · tap a plane for details`
      : `No planes in the air within ${radiusKm} km${watchedPlace() ? ` of ${watchedPlace()!.name}` : ""} right now.`;
  } catch (err) {
    statusEl.textContent = `Couldn't reach the flight feed (${(err as Error).message}). Retrying…`;
  }
}

/** Origins and destinations arrive in the background; redraw when they do. */
async function loadRoutes(sightings: Sighting[]) {
  const queries = sightings
    .filter((s) => s.callsign && s.flightNumber)
    .map((s) => ({ callsign: s.callsign!, ...s.position }));
  const got = await routes.load(queries).catch(() => false);
  if (got && sightings === shown) render();
}

/** Centres everything on a point: the first time it opens the map, list and heights view. */
function useViewer(at: LatLon) {
  const first = viewer == null;
  const switched = centreOf !== watching;
  centreOf = watching;
  viewer = at;
  showViewer(viewer);
  if (first) {
    locateBtn.hidden = true;
    mapPanel.hidden = false;
    heightsPanel.hidden = false;
    nearbyEl.hidden = false;
    skyMap = new SkyMap($("#map"), radiusKm * 1000, (id) => pick(id, true), () => drawHeights());
    new ResizeObserver(() => skyMap?.resize()).observe($("#map"));
  }
  if (compassSupported()) showHeading();
  skyMap!.setViewer(viewer);
  if (first || switched) {
    // A different sky: clear the old planes rather than show them around the wrong place.
    shown = [];
    picked = null;
    render();
    statusEl.textContent = "Looking for planes…";
    window.clearInterval(timer);
    void refresh();
    timer = window.setInterval(refresh, REFRESH_MS);
  }
}

function start() {
  if (gpsStarted) return;
  if (!locationSupported()) {
    coordsEl.textContent = "This browser can't share your location.";
    return;
  }
  gpsStarted = true;
  coordsEl.textContent = "Finding you…";
  void watchLocation(
    (at) => {
      gps = at;
      if (watching === "here") useViewer(at);
    },
    (message) => {
      gpsStarted = false;
      if (watching === "here") coordsEl.textContent = `Location unavailable: ${message}`;
    },
  );
}

document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    window.clearInterval(timer);
    timer = undefined;
  } else if (viewer && timer === undefined) {
    void refresh();
    timer = window.setInterval(refresh, REFRESH_MS);
  }
});

locateBtn.addEventListener("click", () => watchPlace("here"));

drawChips();
if (watching !== "here") {
  // Last time you were watching a saved place: open on it, no location needed.
  watchPlace(watching);
} else {
  // If location was allowed before (always true once installed and used), skip the button.
  // The phone app asks with the system prompt straight away.
  void canStartWithoutTap().then((ok) => ok && start());
}

setupInstall();
