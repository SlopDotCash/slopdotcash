// spec/slopbot/humanChecks.md, "A request fixes its kind, its written steps or question, and the named environment of a device test"; spec/slopbot/humanChecks.md, "A hands-on check is delivered only with a bounded evidence digest beside the verdict and notes"; spec/slopbot/humanChecks.md, "A request binds the requester's wallet and opens only when that wallet's exact deposit is finalized"
import { describe, expect, it } from "vitest";
import { checkFeeInRange, environmentNamed, evidenceSizeInRange } from "../src/screens/checks/text.ts";

describe("human check form bounds", () => {
  it("keeps the fee inside 1.00 to 500.00 USDC (spec/slopbot/humanChecks.md, \"A request binds the requester's wallet and opens only when that wallet's exact deposit is finalized\")", () => {
    expect(checkFeeInRange(999_999n)).toBe(false);
    expect(checkFeeInRange(1_000_000n)).toBe(true);
    expect(checkFeeInRange(500_000_000n)).toBe(true);
    expect(checkFeeInRange(500_000_001n)).toBe(false);
  });

  it("bounds the evidence size at 2 GiB (spec/slopbot/humanChecks.md, \"A hands-on check is delivered only with a bounded evidence digest beside the verdict and notes\")", () => {
    expect(evidenceSizeInRange(0)).toBe(false);
    expect(evidenceSizeInRange(2_147_483_648)).toBe(true);
    expect(evidenceSizeInRange(2_147_483_649)).toBe(false);
  });

  it("names the environment of a device test (spec/slopbot/humanChecks.md, \"A request fixes its kind, its written steps or question, and the named environment of a device test\")", () => {
    expect(environmentNamed("DeviceTest", "  ")).toBe(false);
    expect(environmentNamed("DeviceTest", "Pixel 9, Chrome, Android 16")).toBe(true);
    expect(environmentNamed("ManualQa", "")).toBe(true);
  });
});
