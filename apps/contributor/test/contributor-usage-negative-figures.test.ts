// spec/contributor/evidence.md, "A signed receipt binds the exact disclosure and either no trace or the stored trace"
import { describe, expect, it } from "vitest";
import { type UsageFigures, usageVerdict } from "../src/client/receipts/policy.ts";

const measured: UsageFigures = {
  measured: true,
  available: true,
  inputTokens: 10,
  outputTokens: 5,
  cacheCreationTokens: 0,
  cacheReadTokens: 0,
  totalTokens: 15,
  costIsZero: false,
  sessionCount: 1,
};

describe("usage figures verdict", () => {
  it("does not call negative or fractional usage figures consistent", () => {
    expect(usageVerdict({ ...measured, totalTokens: -15 })).toBe("AvailableEmpty");
    expect(usageVerdict({ ...measured, sessionCount: -1 })).toBe("AvailableEmpty");
    expect(usageVerdict({ ...measured, inputTokens: 1.5 })).toBe("AvailableEmpty");
    expect(usageVerdict({ ...measured, totalTokens: Number.NaN })).toBe("AvailableEmpty");
  });

  it("still accepts measured usage and unavailable zero usage", () => {
    expect(usageVerdict(measured)).toBe("Consistent");
    expect(
      usageVerdict({
        measured: false,
        available: false,
        inputTokens: 0,
        outputTokens: 0,
        cacheCreationTokens: 0,
        cacheReadTokens: 0,
        totalTokens: 0,
        costIsZero: true,
        sessionCount: 0,
      }),
    ).toBe("Consistent");
  });
});
