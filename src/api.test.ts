import { describe, expect, it } from "vitest";
import { apiBase } from "./api";

describe("apiBase", () => {
  it("keeps paths relative on the website", () => {
    expect(apiBase(false, undefined)).toBe("");
  });
  it("points the phone app at the Vercel site", () => {
    expect(apiBase(true, undefined)).toMatch(/^https:\/\/.+\.vercel\.app$/);
  });
  it("uses the configured address and drops a trailing slash", () => {
    expect(apiBase(true, "https://planes.example.com/")).toBe("https://planes.example.com");
    expect(apiBase(false, " https://planes.example.com ")).toBe("https://planes.example.com");
  });
});
