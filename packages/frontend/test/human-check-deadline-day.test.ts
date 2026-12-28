// spec/slopbot/humanChecks.md, "Story: Ask for a hands-on check that only a person can do"
import { describe, expect, it } from "vitest";
import { deadlineLapsed } from "../src/screens/checks/text.ts";

describe("human-check deadline day", () => {
  const now = Date.parse("2027-03-03T00:00:00.000Z");

  it("lapses on an ordinary past deadline and on leap day", () => {
    expect(deadlineLapsed("2026-12-01T00:00:00.000Z", now)).toBe(true);
    expect(deadlineLapsed("2024-02-29T00:00:00.000Z", now)).toBe(true);
  });

  it("does not lapse before a future deadline or without one", () => {
    expect(deadlineLapsed("2027-04-01T00:00:00.000Z", now)).toBe(false);
    expect(deadlineLapsed(null, now)).toBe(false);
    expect(deadlineLapsed("not-a-date", now)).toBe(false);
  });

  it("does not treat a deadline on a day that does not exist as lapsed", () => {
    for (const iso of ["2027-02-30T00:00:00.000Z", "2027-04-31T12:00:00.000Z", "2027-02-29T00:00:00.000Z"]) {
      expect(deadlineLapsed(iso, now)).toBe(false);
    }
  });
});
