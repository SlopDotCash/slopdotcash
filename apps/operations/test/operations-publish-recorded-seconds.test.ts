// spec/operations/release.md, "Every required check binds the same source and built artifact"
import { describe, expect, it } from "vitest";
import { secondsOf } from "../src/release/run/publish.vibe";

describe("secondsOf", () => {
  it("an impossible recorded date reads as no recorded time, not the next month", () => {
    expect(secondsOf("2026-02-30T00:00:00.000Z")).toBe(0);
    expect(secondsOf("2026-04-31T00:00:00Z")).toBe(0);
    expect(secondsOf("not-a-date")).toBe(0);
  });
  it("still reads a real recorded instant", () => {
    expect(secondsOf("2028-02-29T00:00:00.000Z")).toBe(Date.UTC(2028, 1, 29) / 1000);
    expect(secondsOf("2026-11-10T00:00:00Z")).toBe(Date.UTC(2026, 10, 10) / 1000);
  });
});
