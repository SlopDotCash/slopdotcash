import { describe, expect, it } from "vitest";
import { hasCustomVibeQuery } from "../vite.ts";

describe("hasCustomVibeQuery", () => {
  it("recognizes a percent-encoded allowed query key", () => {
    expect(hasCustomVibeQuery("x.vibe?worker%5Ffile=1")).toBe(false);
    expect(hasCustomVibeQuery("x.vibe?custom=1")).toBe(true);
  });
});
