# What Plane

Open it on your phone and see which planes are flying around and above you.

The app asks for your location and shows a street map (OpenStreetMap) with you at
the centre, a ring at the radius you pick (20, 40, 60 or 80 km, remembered for next
time), and every plane inside it as an arrow pointing the way it's flying. Above the
map, a **Heights** side view lines the same planes up left to right with the map, so
planes stacked over the same spot show at their own altitudes. Below it, the
**Nearby** list: tap a row (or a plane on the map or heights view) and it opens to
show origin and destination, take-off and landing times with a progress bar (when
FlightAware is set up), height, speed, where to look, airline, aircraft and whether
it's climbing or descending. It refreshes every 10 seconds and pauses when hidden.

**Saved places:** tap **+ Add a place, like home** at the top, search for an area or
address (for example "Kothrud, Pune"), and it's saved as a chip next to **Near me**. Tap
a chip to watch the sky over that place from anywhere, no location needed; the app opens
on whichever you picked last. Planes on course to fly over the centre within half an
hour get an orange "Over Home in 4 min" tag. Places stay on the device (localStorage);
search goes through `/api/place?q=` (OpenStreetMap's Nominatim).

Colours: sky blue, black text, orange for whatever is picked, white cards, silver grey.

## The Android app

What Plane is also a real Android app, built with [Capacitor](https://capacitorjs.com):
the same screens, packed into an app that uses the phone's own location service and
compass and asks for them with the normal system prompts.

**Install it:** on your Android phone, open
https://github.com/parikavyas/what-plane/releases/tag/android-latest, tap
`what-plane.apk`, then **Install**. The first time, Android asks you to allow installing
apps from your browser. Each push to `main` builds a fresh one there, and it installs as
an update over the last. Every pull request's checks also attach a test build
(Actions > Android app > Artifacts).

The app fetches plane data from the Vercel site's `api/` functions, at
`https://what-plane-ara-f580.vercel.app` unless the repository variable `APP_API_BASE`
says otherwise (Settings > Secrets and variables > Actions > Variables).

These builds are signed with a shared test key (`android/app/test-signing.keystore`),
which is fine for your own phone but not for the Play Store; a store release needs a
private key kept as a secret. The `ios/` folder holds the iPhone project, which needs a
Mac with Xcode to build (`npx cap open ios`).

To work on the app: `npm run build && npx cap sync`, then `npx cap open android` opens
it in Android Studio. The Capacitor tools need Node 24 or newer. App icons and splash
screens come from `assets/` (`npx @capacitor/assets generate`).

## Install the website on a phone

It's a web app you can add to your home screen, where it opens full screen with its
own icon and keeps your location and compass permissions:

- **iPhone / iPad (Safari):** tap Share, then **Add to Home Screen**. The app shows
  this tip until you dismiss it.
- **Android (Chrome) and desktop Chrome or Edge:** tap **Install What Plane** in the
  app, or use the browser menu's Install app.

`public/manifest.webmanifest` and the icons in `public/icons/` describe the app;
`public/sw.js` keeps the app's own files so it opens fast, and never caches plane data.

## How the data flows

Browsers can't read the flight feeds directly (they send no CORS headers), so the
app talks only to its own small server functions in `api/`, which Vercel runs:

- `GET /api/aircraft` asks adsb.lol, then adsb.fi, then airplanes.live for planes
  near you. Like God's Eye View's proxy, it caches answers for a few seconds,
  backs off from a feed that says "slow down", and serves the last good answer if
  every feed is down.
- `POST /api/routes` finds origin and destination: adsb.lol's route database first,
  then adsbdb.com (adsb.lol often answers with nothing). A route only shows if the
  plane is near the path between the two airports, so out-of-date routes are left out.
- `GET /api/flight` asks FlightAware AeroAPI for take-off and landing times. It
  only works when the `FLIGHTAWARE_API_KEY` environment variable is set; without
  it the rows simply show no times.
- `GET /api/place` turns your coordinates into a place name with OpenStreetMap's
  Nominatim.

## Host it on Vercel

1. Sign in at https://vercel.com with GitHub, choose Add New > Project, and
   import this repository. Vercel detects Vite and the `api/` functions; keep
   the defaults and deploy.
2. Optional, for take-off and landing times: create a personal AeroAPI key at
   https://www.flightaware.com/aeroapi/ and add it in the Vercel project under
   Settings > Environment Variables as `FLIGHTAWARE_API_KEY`, then redeploy.

Every push to `main` redeploys, and each pull request gets its own preview link.

## Run it locally

```sh
npm install
npx vercel dev   # runs the site and the api/ functions together
npm test         # unit tests
npm run build    # static site in dist/
```

Plain `npm run dev` serves the page but not the `api/` functions, so no planes load.
Browsers only share location over HTTPS or on localhost.

## Layout

- `api/aircraft.ts`, `api/routes.ts`, `api/flight.ts`, `api/place.ts` the server functions
- `api/_lib/feeds.ts` feed order, caching and back-off for live aircraft
- `api/_lib/routes.ts` route lookup (adsb.lol, then adsbdb) and the on-route check
- `api/_lib/flight.ts` picks the airborne leg out of FlightAware's answer
- `src/main.ts` location, polling, header and the Nearby list
- `src/map.ts` the Leaflet street map with you and the planes
- `src/compass.ts` which way the phone is facing
- `src/location.ts` where you are (phone's location service in the app, browser's on the site)
- `src/api.ts` the address of the `api/` functions (same site, or the Vercel site from the app)
- `capacitor.config.ts`, `android/`, `ios/` the phone app
- `src/feed.ts` asks `/api/aircraft` for planes
- `src/aircraft.ts` turns raw records into sorted sightings
- `src/geo.ts` distance, bearing and elevation-angle maths
- `src/airlines.ts` airline names from callsign prefixes (DAL123 is Delta)
- `src/types.ts` plain names for aircraft type codes (B38M is a Boeing 737 MAX 8)
- `src/routes.ts` looks up and caches flight routes
- `src/flights.ts` looks up and caches take-off and landing times
- `src/radar.ts` compass heading maths (and the older radar drawing)
