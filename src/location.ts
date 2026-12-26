// Where you are. In the phone app this uses the phone's own location service (with the
// system permission prompt); on the website it uses the browser's geolocation.

import { Capacitor } from "@capacitor/core";
import { Geolocation } from "@capacitor/geolocation";
import type { LatLon } from "./geo";

export const isNativeApp = (): boolean => Capacitor.isNativePlatform();

export function locationSupported(): boolean {
  return isNativeApp() || "geolocation" in navigator;
}

/** True when we can start without a tap: the app always can (the system asks), the site once allowed. */
export async function canStartWithoutTap(): Promise<boolean> {
  if (isNativeApp()) return true;
  try {
    const p = await navigator.permissions?.query({ name: "geolocation" });
    return p?.state === "granted";
  } catch {
    return false;
  }
}

/** Calls back with every new position. Errors are plain-English messages. */
export async function watchLocation(onPos: (at: LatLon) => void, onError: (message: string) => void): Promise<void> {
  if (!isNativeApp()) {
    navigator.geolocation.watchPosition(
      (pos) => onPos({ lat: pos.coords.latitude, lon: pos.coords.longitude }),
      (err) => onError(err.message),
      { enableHighAccuracy: false, maximumAge: 60_000 },
    );
    return;
  }
  try {
    let perm = await Geolocation.checkPermissions();
    if (perm.location !== "granted" && perm.coarseLocation !== "granted") {
      perm = await Geolocation.requestPermissions({ permissions: ["location", "coarseLocation"] });
    }
    if (perm.location !== "granted" && perm.coarseLocation !== "granted") {
      onError("location is turned off for What Plane. Allow it in your phone's Settings > Apps > What Plane.");
      return;
    }
    await Geolocation.watchPosition({ enableHighAccuracy: false, maximumAge: 60_000, timeout: 30_000 }, (pos, err) => {
      if (pos) onPos({ lat: pos.coords.latitude, lon: pos.coords.longitude });
      else if (err) onError(String((err as { message?: string }).message ?? err));
    });
  } catch (err) {
    onError((err as Error).message ?? "the phone couldn't find you");
  }
}
