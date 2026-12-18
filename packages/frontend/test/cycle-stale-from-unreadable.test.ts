import { describe, expect, it } from "vitest";
import { staleFrom } from "../src/screens/cycles/boundary.ts";

describe("staleFrom", () => {
  it("an unreadable generation time is stale at once instead of never", () => {
    expect(staleFrom("not-a-date")).toBe(0);
    expect(staleFrom("")).toBe(0);
    const generatedAt = "2026-12-19T00:00:00.000Z";
    expect(staleFrom(generatedAt)).toBeGreaterThan(Date.parse(generatedAt));
  });
});
