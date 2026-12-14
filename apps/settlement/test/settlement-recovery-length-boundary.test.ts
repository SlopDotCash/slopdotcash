// spec/settlement/directBounty.md, "A recovered request changes only an unpaid leg after exact retirement"
import { describe, expect, it } from "vitest";
import { planEvmRecovery, spentLeg } from "../src/direct/recoveryPlan.ts";

describe("EVM recovery plan lengths", () => {
  it("plans no recovery when the paid flags do not cover every nonce", () => {
    expect(planEvmRecovery([5n, 3n], [true], 10n, false, false)).toEqual({ legIndex: -1, consumed: false, blockedByLower: false });
    expect(spentLeg([5n], [], 10n)).toBe(-1);
    expect(planEvmRecovery([5n, 3n], [true, false], 10n, false, false)).toEqual({ legIndex: 1, consumed: true, blockedByLower: false });
  });
});
