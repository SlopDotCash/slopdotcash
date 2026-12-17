import { describe, expect, it } from "vitest";
import { planEvmRecovery } from "../src/direct/recoveryPlan.ts";
describe("empty recovery plan", () => {
  it("an empty recovery plan names no leg", () => {
    expect(planEvmRecovery([], [], 0n, false, true)).toEqual({ legIndex: -1, consumed: false, blockedByLower: false });
    expect(planEvmRecovery([5n], [false], 10n, false, false)).toEqual({ legIndex: 0, consumed: true, blockedByLower: false });
  });
});
