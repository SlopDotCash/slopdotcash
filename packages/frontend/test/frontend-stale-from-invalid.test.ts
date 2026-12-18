import { describe, expect, it } from "vitest";
import { staleFrom } from "../src/screens/cycles/boundary.ts";

describe("staleFrom invalid generation time", () => {
  it("is already stale instead of never stale", () => {
    expect(staleFrom("not-a-date")).toBe(0);
    expect(staleFrom("2026-13-01T00:00:00Z")).toBe(0);
    expect(staleFrom("2026-12-18T00:00:00Z")).toBeGreaterThan(Date.parse("2026-12-18T00:00:00Z"));
  });
});
