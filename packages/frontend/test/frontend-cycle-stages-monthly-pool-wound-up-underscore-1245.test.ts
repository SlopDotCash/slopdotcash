import { parsePeriod } from "@repo/settlement/kernels/calendar";
import { describe, expect, it } from "vitest";
import { cycleTerminal, reminderShown, stagesOf, terminalMessage } from "../src/screens/cycles/stages.ts";

const facts = (kind: string, state: string) =>
  ({
    record: { kind, state, settledAt: null, approvedAt: null, reviewEndsAt: null, reward: { capMinor: "100" } },
    view: undefined,
    period: parsePeriod("2026-12"),
    capMinor: 0n,
    from: "2026-12-01T00:00:00.000Z",
    to: "2027-01-01T00:00:00.000Z",
    nowMs: Date.parse("2026-12-28T00:00:00.000Z"),
  }) as never;

describe("a cycle recorded with underscores", () => {
  it("still reads its funding reminder", () => {
    expect(reminderShown(facts("monthly_pool", "review"))).toBe(reminderShown(facts("monthly-pool", "review")));
    expect(reminderShown(facts("external_prize_share", "review"))).toBe(reminderShown(facts("external-prize-share", "review")));
    expect(reminderShown(facts("monthly_pool", "closed_no_awards"))).toBe(reminderShown(facts("monthly-pool", "closed-no-awards")));
  });
  it("still advances its stage indicator", () => {
    expect(stagesOf(facts("monthly_pool", "settlement_planned")).current).toBe(3);
    expect(stagesOf(facts("monthly_pool", "payment_ready")).current).toBe(2);
    expect(stagesOf(facts("monthly-pool", "settlement-planned")).current).toBe(3);
  });
  it("still reads as terminal", () => {
    expect(terminalMessage({ kind: "external_prize_share" } as never)).toBe("External prize · not paid by Slop");
    expect(terminalMessage({ kind: "monthly_pool", state: "wound_up" } as never)).toBe("Vault returned · awards unfunded");
    expect(cycleTerminal({ kind: "monthly_pool", state: "closed_no_awards" } as never)).toBe(true);
    expect(cycleTerminal({ kind: "monthly-pool", state: "review" } as never)).toBe(false);
  });
});
