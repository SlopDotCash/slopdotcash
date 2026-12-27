import { describe, expect, it } from "vitest";
import { contributorStateLabel, cycleLifecycleLabel, cycleStateLabel } from "../src/screens/cycles/labels.ts";

describe("cycle state labels for unknown states", () => {
  it("keeps known labels", () => {
    expect(contributorStateLabel("paid")).toBe("Paid");
    expect(cycleStateLabel("review")).toBe("Under review");
  });
  it.each(["toString", "constructor", "hasOwnProperty", "__proto__", "valueOf", "future-state", ""])(
    "echoes unknown state %j instead of resolving Object.prototype members",
    (state) => {
      expect(contributorStateLabel(state as never)).toBe(state);
      expect(cycleStateLabel(state as never)).toBe(state);
      expect(cycleLifecycleLabel({ state, approvedAt: null, reviewEndsAt: null } as never, 0)).toBe(state);
    },
  );
});
