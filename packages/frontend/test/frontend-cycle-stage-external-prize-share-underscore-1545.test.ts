import { describe, expect, it } from "vitest";
import { cycleTerminal, lifecycleOf, reminderShown, terminalMessage } from "../src/screens/cycles/stages.ts";

const record = (kind: string, state: string) => ({ kind, state, settledAt: null, reward: { capMinor: "100" } }) as never;
const facts = (kind: string, state: string) => ({
  record: record(kind, state),
  view: undefined,
  period: {} as never,
  capMinor: 100n,
  from: "2026-12-01T00:00:00Z",
  to: "2026-12-31T00:00:00Z",
  nowMs: Date.parse("2026-12-30T00:00:00Z"),
}) as never;

describe("a cycle recorded with underscores", () => {
  it("still reads its terminal message and state", () => {
    expect(terminalMessage(record("external_prize_share", "review"))).toBe("External prize \u00b7 not paid by Slop");
    expect(terminalMessage(record("monthly_pool", "wound_up"))).toBe("Vault returned \u00b7 awards unfunded");
    expect(terminalMessage(record("monthly-pool", "review"))).toBeUndefined();
    expect(cycleTerminal(record("monthly_pool", "closed_no_awards"))).toBe(true);
    expect(cycleTerminal(record("monthly-pool", "review"))).toBe(false);
  });
  it("still reads its lifecycle and reminder as the hyphen spelling", () => {
    expect(lifecycleOf({ record: record("monthly_pool", "payment_ready"), view: undefined })).toBe("payment-ready");
    expect(lifecycleOf({ record: undefined, view: { cycle: { status: "Live" } } as never })).toBe("live");
    expect(reminderShown(facts("monthly_pool", "closed_no_awards"))).toBe(reminderShown(facts("monthly-pool", "closed-no-awards")));
  });
});
