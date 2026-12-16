// spec/contributor/evidence.md, "A signed receipt binds the exact disclosure and either no trace or the stored trace"
import { describe, expect, it } from "vitest";
import { usageVerdict, type UsageFigures } from "../src/client/receipts/policy.ts";

const figures = (patch: Partial<UsageFigures>): UsageFigures => ({
  measured: true,
  available: true,
  inputTokens: 5,
  outputTokens: 5,
  cacheCreationTokens: 0,
  cacheReadTokens: 0,
  totalTokens: 10,
  costIsZero: false,
  sessionCount: 1,
  ...patch,
});

describe("usage figures", () => {
  it("does not call negative token or session counts consistent", () => {
    expect(usageVerdict(figures({}))).toBe("Consistent");
    expect(usageVerdict(figures({ inputTokens: -5 }))).toBe("AvailableEmpty");
    expect(usageVerdict(figures({ totalTokens: -10 }))).toBe("AvailableEmpty");
    expect(usageVerdict(figures({ sessionCount: -1 }))).toBe("AvailableEmpty");
  });
});
