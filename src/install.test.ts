import { describe, expect, it } from "vitest";
import { isIosBrowser } from "./install";

describe("isIosBrowser", () => {
  it("spots iPhones and iPads", () => {
    expect(isIosBrowser("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)", 5)).toBe(true);
    // iPadOS Safari says it's a Mac, but Macs have no touch screen.
    expect(isIosBrowser("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 5)).toBe(true);
  });
  it("leaves out Macs and Android", () => {
    expect(isIosBrowser("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 0)).toBe(false);
    expect(isIosBrowser("Mozilla/5.0 (Linux; Android 15; Pixel 9)", 5)).toBe(false);
  });
});
