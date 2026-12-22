// spec/frontend/views.md, "A cycle page publishes the month's pay day, and reads late only when a published record shows the month unsettled after it"
import { describe, expect, it } from "vitest";
import { cycleTerminal, lifecycleOf, stagesOf, terminalMessage } from "../src/screens/cycles/stages.ts";

const record = (state: string, kind = "monthly-pool") => ({ state, kind, settledAt: "2026-12-20T00:00:00.000Z", approvedAt: "2026-12-10T00:00:00.000Z", reviewEndsAt: null, reward: { capMinor: "1000000" } }) as never;
const facts = (state: string) => ({ record: record(state), view: undefined, period: "2026-12" as never, capMinor: 1000000n, from: "2026-12-01T00:00:00.000Z", to: "2027-01-01T00:00:00.000Z", nowMs: Date.parse("2026-12-22T00:00:00.000Z") });

describe("cycle stage recording spelling", () => {
  it("shows a padded cycle stage the same as an ordinary one", () => {
    expect(lifecycleOf({ record: record(" Paid "), view: undefined })).toBe("paid");
    expect(lifecycleOf({ record: undefined, view: { cycle: { status: " Live " } } as never })).toBe("live");
    expect(terminalMessage(record(" Wound-Up "))).toBe("Vault returned · awards unfunded");
    expect(terminalMessage(record("paid", " External-Prize-Share "))).toBe("External prize · not paid by Slop");
    expect(cycleTerminal(record(" Closed-No-Awards "))).toBe(true);
    expect(stagesOf(facts(" PAID "))).toEqual(stagesOf(facts("paid")));
    expect(stagesOf(facts("paid")).current).toBe(3);
  });

  it("still shows an ordinary cycle stage as before", () => {
    expect(lifecycleOf({ record: record("review"), view: undefined })).toBe("review");
    expect(terminalMessage(record("paid"))).toBeUndefined();
    expect(cycleTerminal(record("paid"))).toBe(false);
  });
});
