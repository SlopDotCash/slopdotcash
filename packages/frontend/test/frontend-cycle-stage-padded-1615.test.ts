// spec/frontend/views.md, "A cycle page publishes the month's pay day, and reads late only when a published record shows the month unsettled after it"
import { describe, expect, it } from "vitest";
import { cycleLifecyclePresentation, cycleStateLabel } from "../src/screens/cycles/labels.ts";
import { cycleTerminal, lifecycleOf, reminderShown, stagesOf, terminalMessage } from "../src/screens/cycles/stages.ts";

const facts = (pad: (value: string) => string) => ({
  record: {
    kind: pad("monthly-pool"), state: pad("paid"), settledAt: "2026-12-20T00:00:00.000Z",
    approvedAt: "2026-12-10T00:00:00.000Z", reviewEndsAt: "2026-12-09T00:00:00.000Z",
    reward: { capMinor: "1000000" },
  },
  view: undefined, period: 202612, capMinor: 1000000n,
  from: "2026-12-01T00:00:00.000Z", to: "2027-01-01T00:00:00.000Z",
  nowMs: Date.parse("2026-12-22T00:00:00.000Z"),
}) as never;
const padded = (value: string) => ` ${value} `;
const plain = (value: string) => value;

describe("cycle stage recording spelling", () => {
  it("stages and labels a padded paid cycle the same as an ordinary one", () => {
    expect(lifecycleOf(facts(padded))).toBe("paid");
    expect(stagesOf(facts(padded))).toEqual(stagesOf(facts(plain)));
    expect(stagesOf(facts(plain)).current).toBe(3);
    expect(reminderShown(facts(padded))).toBe(reminderShown(facts(plain)));
    expect(cycleStateLabel(" Paid " as never)).toBe("Paid");
    expect(cycleStateLabel(" Weird " as never)).toBe("Weird");
    expect(cycleLifecyclePresentation({ state: " Paid ", approvedAt: null, reviewEndsAt: null } as never, 0).tone).toBe("Positive");
  });

  it("keeps a padded live view live and a padded terminal cycle terminal", () => {
    expect(lifecycleOf({ record: undefined, view: { cycle: { status: " Live " } } } as never)).toBe("live");
    expect(terminalMessage({ kind: " External-Prize-Share ", state: "paid" } as never)).toBe("External prize · not paid by Slop");
    expect(terminalMessage({ kind: "monthly-pool", state: " Wound-Up " } as never)).toBe("Vault returned · awards unfunded");
    expect(cycleTerminal({ kind: "monthly-pool", state: " Closed-No-Awards " } as never)).toBe(true);
    expect(cycleTerminal({ kind: "monthly-pool", state: "review" } as never)).toBe(false);
  });
});
