// Where the app's own /api functions live. On the website they're on the same host, so
// paths stay relative. The phone app is served from files inside the app, so it needs the
// full address of the Vercel site; set VITE_API_BASE at build time to change it.

import { Capacitor } from "@capacitor/core";

export const DEFAULT_APP_API_BASE = "https://what-plane-ara-f580.vercel.app";

export function apiBase(native: boolean, configured: string | undefined): string {
  const base = (configured ?? "").trim() || (native ? DEFAULT_APP_API_BASE : "");
  return base.replace(/\/+$/, "");
}

const BASE = apiBase(Capacitor.isNativePlatform(), import.meta.env.VITE_API_BASE);

/** Turns "/api/aircraft?..." into the address to fetch. */
export function apiUrl(path: string): string {
  return BASE + path;
}
