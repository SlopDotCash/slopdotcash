// spec/slopbot/humanChecks.md, "A claim waits 24 hours for the requester to assign the claimer's wallet on chain, and the record follows only the chain"
import { describe, expect, it } from "vitest";
import { utcTime } from "../src/screens/checks/text.ts";

describe("check date impossible", () => {
  it("does not roll an impossible date into the next month", () => {
    expect(utcTime("2026-02-30T00:00:00Z")).toBe("2026-02-30T00:00:00Z");
    expect(utcTime("2026-04-31T00:00:00Z")).toBe("2026-04-31T00:00:00Z");
    expect(utcTime("2025-02-29T00:00:00Z")).toBe("2025-02-29T00:00:00Z");
  });
  it("still formats a real date", () => {
    expect(utcTime("2024-02-29T00:00:00Z")).toContain("Feb 29, 2024");
    expect(utcTime("not-a-date")).toBe("not-a-date");
  });
});
