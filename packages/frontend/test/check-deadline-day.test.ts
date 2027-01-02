// spec/slopbot/humanChecks.md, "A claim waits 24 hours for the requester to assign the claimer's wallet on chain, and the record follows only the chain"
import { describe, expect, it } from "vitest";
import { deadlinePassed } from "../src/screens/checks/text.ts";

const nowMs = Date.parse("2026-12-26T00:00:00.000Z");

describe("human check deadline day", () => {
  it("lapses for a deadline on a day that exists, leap day included", () => {
    expect(deadlinePassed("2026-12-10T00:00:00.000Z", nowMs)).toBe(true);
    expect(deadlinePassed("2024-02-29T00:00:00.000Z", Date.parse("2024-03-01T00:00:00.000Z"))).toBe(true);
    expect(deadlinePassed("2027-01-10T00:00:00.000Z", nowMs)).toBe(false);
    expect(deadlinePassed(null, nowMs)).toBe(false);
  });

  it("does not lapse for a deadline on a day that does not exist", () => {
    for (const iso of ["2026-02-30T00:00:00.000Z", "2026-04-31T00:00:00.000Z", "2027-02-29T00:00:00.000Z"]) {
      expect(deadlinePassed(iso, nowMs)).toBe(false);
    }
  });
});
