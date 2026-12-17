import { describe, expect, it } from "vitest";
import { matchesPathGlob } from "../server.ts";
describe("matchesPathGlob trailing /**", () => {
  it("matches the base path itself and everything under it", () => {
    expect(matchesPathGlob("/api/**", "/api")).toBe(true);
    expect(matchesPathGlob("/api/**", "/api/")).toBe(true);
    expect(matchesPathGlob("/api/**", "/api/users/1")).toBe(true);
  });
  it("does not match a sibling prefix", () => {
    expect(matchesPathGlob("/api/**", "/apix")).toBe(false);
    expect(matchesPathGlob("/api/**", "/other")).toBe(false);
  });
});
