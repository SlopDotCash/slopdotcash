// spec/contributor/evidence.md, "A signed receipt binds the exact disclosure and either no trace or the stored trace"
import { describe, expect, it } from "vitest";
import { usageVerdict } from "../src/client/receipts/policy.ts";

const measured = {
  measured: true,
  available: true,
  inputTokens: 100,
  outputTokens: 20,
  cacheCreationTokens: 3,
  cacheReadTokens: 7,
  totalTokens: 130,
  costIsZero: false,
  sessionCount: 1,
};

describe("usage verdict (spec/contributor/evidence.md, \"A signed receipt binds the exact disclosure and either no trace or the stored trace\")", () => {
  it("keeps a total that covers its parts", () => {
    expect(usageVerdict(measured)).toBe("Consistent");
    expect(usageVerdict({ ...measured, totalTokens: 200 })).toBe("Consistent");
  });

  it("refuses a total smaller than the parts it names", () => {
    expect(usageVerdict({ ...measured, totalTokens: 129 })).toBe("AvailableEmpty");
    expect(usageVerdict({ ...measured, inputTokens: 1_000_000, totalTokens: 1 })).toBe("AvailableEmpty");
  });
});
