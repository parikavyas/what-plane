// Lets people put What Plane on their home screen. Android and desktop Chrome offer an
// install prompt we can trigger from a button; iPhone needs Share > Add to Home Screen.

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

import { Capacitor } from "@capacitor/core";

const TIP_KEY = "what-plane:ios-tip-dismissed";

export function isStandalone(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

/** iPhone or iPad Safari, which can install but has no install prompt. */
export function isIosBrowser(ua: string, maxTouchPoints: number): boolean {
  const iPhone = /iPhone|iPod/.test(ua);
  const iPad = /iPad/.test(ua) || (/Macintosh/.test(ua) && maxTouchPoints > 1);
  return iPhone || iPad;
}

export function setupInstall(): void {
  // Already a real app: no service worker, no install button or tip.
  if (Capacitor.isNativePlatform()) return;
  if ("serviceWorker" in navigator && import.meta.env.PROD) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // The app works without it; it only makes start-up faster and allows installing.
      });
    });
  }
  if (isStandalone()) return;

  const button = document.querySelector<HTMLButtonElement>("#install")!;
  let deferred: InstallPromptEvent | null = null;
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e as InstallPromptEvent;
    button.hidden = false;
  });
  button.addEventListener("click", async () => {
    if (!deferred) return;
    await deferred.prompt();
    await deferred.userChoice.catch(() => null);
    deferred = null;
    button.hidden = true;
  });
  window.addEventListener("appinstalled", () => (button.hidden = true));

  const tip = document.querySelector<HTMLElement>("#ios-tip")!;
  if (isIosBrowser(navigator.userAgent, navigator.maxTouchPoints) && !localStorage.getItem(TIP_KEY)) {
    tip.hidden = false;
    document.querySelector("#ios-tip-close")!.addEventListener("click", () => {
      tip.hidden = true;
      localStorage.setItem(TIP_KEY, "1");
    });
  }
}
