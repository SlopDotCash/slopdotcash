// spec/contributor/evidence.md, "A signed receipt binds the exact disclosure and either no trace or the stored trace"
import { expect, test } from "vitest";
import { usageVerdict } from "../src/client/receipts/policy.ts";

test('negative usage figures are not a consistent receipt (spec/contributor/evidence.md, "A signed receipt binds the exact disclosure")', () => {
  const base = { measured: true, available: true, inputTokens: 10, outputTokens: 5, cacheCreationTokens: 0, cacheReadTokens: 0, totalTokens: 15, costIsZero: false, sessionCount: 1 };
  expect(usageVerdict(base)).toBe("Consistent");
  expect(usageVerdict({ ...base, totalTokens: -15 })).not.toBe("Consistent");
  expect(usageVerdict({ ...base, inputTokens: -10, totalTokens: 15 })).not.toBe("Consistent");
  expect(usageVerdict({ ...base, sessionCount: -1 })).not.toBe("Consistent");
  expect(usageVerdict({ ...base, totalTokens: Number.NaN })).not.toBe("Consistent");
  expect(usageVerdict({ ...base, totalTokens: Number.POSITIVE_INFINITY })).toBe("AvailableEmpty");
  expect(usageVerdict({ ...base, inputTokens: Number.POSITIVE_INFINITY })).toBe("AvailableEmpty");
  expect(usageVerdict({ ...base, sessionCount: Number.POSITIVE_INFINITY })).toBe("AvailableEmpty");
});
