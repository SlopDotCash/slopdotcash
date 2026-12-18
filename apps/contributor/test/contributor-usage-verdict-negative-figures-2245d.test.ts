// spec/contributor/evidence.md, "A signed receipt binds the exact disclosure and either no trace or the stored trace"
import { describe, expect, it } from "vitest";
import { usageVerdict, type UsageFigures } from "../src/client/receipts/policy.ts";

const figures = (change: Partial<UsageFigures>): UsageFigures => ({
  measured: true,
  available: true,
  inputTokens: 10,
  outputTokens: 5,
  cacheCreationTokens: 0,
  cacheReadTokens: 0,
  totalTokens: 15,
  costIsZero: false,
  sessionCount: 1,
  ...change,
});

describe("usageVerdict available figures", () => {
  it("accepts whole non-negative counts", () => {
    expect(usageVerdict(figures({}))).toBe("Consistent");
  });

  it("does not call negative or fractional counts consistent", () => {
    expect(usageVerdict(figures({ inputTokens: -10, totalTokens: 15 }))).toBe("AvailableEmpty");
    expect(usageVerdict(figures({ sessionCount: -1 }))).toBe("AvailableEmpty");
    expect(usageVerdict(figures({ totalTokens: 15.5 }))).toBe("AvailableEmpty");
    expect(usageVerdict(figures({ outputTokens: Number.NaN }))).toBe("AvailableEmpty");
  });
});
