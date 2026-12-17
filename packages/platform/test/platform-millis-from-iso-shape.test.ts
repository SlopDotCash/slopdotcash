import { describe, expect, it } from "vitest";
import { millisFromIso } from "../src/times.ts";
describe("millis from iso shape", () => {
  it("millis from iso reads only an iso instant", () => {
    expect(millisFromIso("Jan 1, 2026")).toBeNaN();
    expect(millisFromIso("2026-01-01T00:00:00.000Z")).toBe(Date.UTC(2026, 0, 1));
    expect(millisFromIso("2026-01-01T07:00:00+07:00")).toBe(Date.UTC(2026, 0, 1));
  });
});
