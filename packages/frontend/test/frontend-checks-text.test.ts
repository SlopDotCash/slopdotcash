// spec/slopbot/humanChecks.md, "A claim waits 24 hours for the requester to assign the claimer's wallet on chain, and the record follows only the chain"
import { describe, expect, it } from "vitest";
import { utcTime } from "../src/screens/checks/text.ts";

describe("human check time", () => {
  it("shows a stored instant in UTC", () => {
    expect(utcTime("2026-02-28T10:00:00Z")).toBe("Feb 28, 2026, 10:00 UTC");
    expect(utcTime("2024-02-29T10:00:00.000Z")).toBe("Feb 29, 2024, 10:00 UTC");
  });

  it("shows a day the calendar lacks as stored, not as the day it rolls into", () => {
    expect(utcTime("2026-02-30T10:00:00Z")).toBe("2026-02-30T10:00:00Z");
    expect(utcTime("2026-04-31T10:00:00Z")).toBe("2026-04-31T10:00:00Z");
    expect(utcTime("2026-01-01T24:00:00Z")).toBe("2026-01-01T24:00:00Z");
  });
});
