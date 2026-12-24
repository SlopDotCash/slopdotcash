import { parsePeriod } from "@repo/settlement/kernels/calendar";
import { describe, expect, it } from "vitest";
import { paidCycle } from "../src/screens/cycles/fixtures.ts";
import { stagesOf } from "../src/screens/cycles/stages.ts";

const period = parsePeriod("2026-10");
if (period === undefined) throw new Error("2026-10");
const facts = (settledAt: string) => ({
  record: { ...paidCycle, settledAt },
  view: undefined,
  period,
  capMinor: 0n,
  from: paidCycle.contributionWindow.from,
  to: paidCycle.contributionWindow.to,
  nowMs: Date.parse("2026-12-08T00:00:00.000Z"),
});

describe("cycle blank settledAt", () => {
  it("shows Unverified for a blank settledAt", () => {
    expect(stagesOf(facts("   ")).stages[3]?.description).toBe("Unverified");
  });
  it("keeps a real settledAt unchanged", () => {
    expect(stagesOf(facts(paidCycle.settledAt ?? "")).stages[3]?.description).toContain("Paid");
  });
});
