// The heights view: a side-on look at the same planes as the map, lined up with it
// left to right, so planes stacked over the same spot on the map show at their own heights.

export const TOP_FT = 45_000;
const TICKS_FT = [10_000, 20_000, 30_000, 40_000];
const PAD_TOP = 8;
const PAD_BOTTOM = 14; // room for the ground line

export interface HeightPlane {
  id: string;
  label: string;
  altitudeFt: number;
  /** Horizontal position in px, the same as the plane's x on the map. */
  x: number;
  /** Which way it's heading across the screen, so the icon can face that way. */
  goingEast: boolean;
  picked: boolean;
}

/** Vertical position in px from the top for an altitude, ground at the bottom. */
export function heightY(altitudeFt: number, height: number): number {
  const ft = Math.min(Math.max(altitudeFt, 0), TOP_FT);
  const usable = height - PAD_TOP - PAD_BOTTOM;
  return PAD_TOP + usable * (1 - ft / TOP_FT);
}

/** "12,000 ft", rounded to the nearest hundred so the labels stay short. */
export function shortAltitude(ft: number): string {
  return `${(Math.round(ft / 100) * 100).toLocaleString("en-US")} ft`;
}

const PLANE_PATH =
  "M12 2 L13.6 8.4 L22 12.6 L22 14.4 L13.6 12.2 L13 17.6 L15.6 19.6 L15.6 21 L12 20 L8.4 21 L8.4 19.6 L11 17.6 L10.4 12.2 L2 14.4 L2 12.6 L10.4 8.4 Z";

export function renderHeights(
  host: HTMLElement,
  planes: HeightPlane[],
  youX: number,
  onPick: (id: string) => void,
): void {
  const height = host.clientHeight || 170;
  const width = host.clientWidth || 340;
  const parts: HTMLElement[] = [];

  for (const ft of TICKS_FT) {
    const y = heightY(ft, height);
    const line = div("h-tick", { top: `${y}px` });
    const label = document.createElement("span");
    label.textContent = `${ft / 1000}k ft`;
    line.append(label);
    parts.push(line);
  }
  parts.push(div("h-ground", { bottom: `${PAD_BOTTOM - 2}px` }));
  parts.push(div("h-you", { left: `${youX}px`, bottom: `${PAD_BOTTOM - 6}px` }));

  // Picked plane last so it's drawn on top.
  const ordered = [...planes].sort((a, b) => Number(a.picked) - Number(b.picked));
  for (const p of ordered) {
    const y = heightY(p.altitudeFt, height);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = p.picked ? "h-plane picked" : "h-plane";
    btn.style.left = `${p.x}px`;
    btn.style.top = `${y}px`;
    btn.setAttribute("aria-label", `${p.label}, ${shortAltitude(p.altitudeFt)}`);
    btn.addEventListener("click", () => onPick(p.id));

    const stem = document.createElement("span");
    stem.className = "h-stem";
    stem.style.height = `${Math.max(0, height - PAD_BOTTOM - y - 11)}px`;
    const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    icon.setAttribute("viewBox", "0 0 24 24");
    icon.setAttribute("aria-hidden", "true");
    icon.style.transform = `rotate(${p.goingEast ? 90 : -90}deg)`;
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", PLANE_PATH);
    icon.append(path);
    const tag = document.createElement("span");
    tag.className = p.x > width - 90 ? "h-tag left" : "h-tag";
    tag.textContent = p.picked ? `${p.label} · ${shortAltitude(p.altitudeFt)}` : shortAltitude(p.altitudeFt);
    btn.append(stem, icon, tag);
    parts.push(btn);
  }
  host.replaceChildren(...parts);
}

function div(className: string, style: Partial<CSSStyleDeclaration>): HTMLDivElement {
  const el = document.createElement("div");
  el.className = className;
  Object.assign(el.style, style);
  return el;
}
