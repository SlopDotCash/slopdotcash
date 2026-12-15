// spec/contributor/evidence.md, "A signed receipt binds the exact disclosure and either no trace or the stored trace"
import { describe, expect, it } from "vitest";
import { usageVerdict } from "../src/client/receipts/policy.ts";

const figures = {
  measured: true, available: true, inputTokens: 10, outputTokens: 5, cacheCreationTokens: 0,
  cacheReadTokens: 2, totalTokens: 17, costIsZero: false, sessionCount: 1,
};

describe("usage verdict figures", () => {
  it("reads impossible figures as not consistent", () => {
    expect(usageVerdict({ ...figures, inputTokens: -1 })).toBe("AvailableEmpty");
    expect(usageVerdict({ ...figures, totalTokens: -17, sessionCount: -1 })).toBe("AvailableEmpty");
    expect(usageVerdict({ ...figures, outputTokens: 2.5 })).toBe("AvailableEmpty");
    expect(usageVerdict({ ...figures, sessionCount: Number.NaN })).toBe("AvailableEmpty");
  });
  it("still reads whole non-negative figures as consistent", () => {
    expect(usageVerdict(figures)).toBe("Consistent");
    expect(usageVerdict({ ...figures, measured: false })).toBe("AvailableEmpty");
  });
});
