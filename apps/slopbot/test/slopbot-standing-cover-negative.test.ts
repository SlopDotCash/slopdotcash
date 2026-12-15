// spec/slopbot/submissionFeeGate.md, "Only a live fee with a published contract asks, and only a new outside pull request of a project with the setting on"
import { describe, expect, it } from "vitest";
import { standingDepositCovers } from "../src/fee/standingRules.ts";

const facts = (openCovered: number) => ({
  deposit: { paidAt: "2026-01-01T00:00:00.000Z", withdrawRequestedAt: null, outcome: null },
  accepted: true,
  mergedOnProject: true,
  openCovered,
  openedAt: "2026-01-02T00:00:00.000Z",
});

describe("standing cover negative", () => {
  it("a negative open count covers nothing", () => {
    expect(standingDepositCovers(facts(-1))).toBe(false);
  });
  it("a real count below the cap still covers", () => {
    expect(standingDepositCovers(facts(0))).toBe(true);
    expect(standingDepositCovers(facts(9))).toBe(true);
    expect(standingDepositCovers(facts(10))).toBe(false);
  });
});
