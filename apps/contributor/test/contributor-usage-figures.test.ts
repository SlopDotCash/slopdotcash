// spec/contributor/evidence.md, "A signed receipt binds the exact disclosure and either no trace or the stored trace"
import { describe, expect, it } from "vitest";
import { usageVerdict } from "../src/client/receipts/policy.ts";

const figures = { measured: true, available: true, inputTokens: 1, outputTokens: 1, cacheCreationTokens: 0, cacheReadTokens: 0, totalTokens: 2, costIsZero: false, sessionCount: 1 };

describe("usage verdict", () => {
  it("does not call non-finite or negative figures consistent", () => {
    expect(usageVerdict({ ...figures, totalTokens: Number.NaN })).toBe("AvailableEmpty");
    expect(usageVerdict({ ...figures, sessionCount: Number.POSITIVE_INFINITY })).toBe("AvailableEmpty");
    expect(usageVerdict({ ...figures, inputTokens: -1 })).toBe("AvailableEmpty");
    expect(usageVerdict({ ...figures, totalTokens: 2.5 })).toBe("AvailableEmpty");
    expect(usageVerdict(figures)).toBe("Consistent");
  });
});
