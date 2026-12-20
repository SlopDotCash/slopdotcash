// spec/backend/bindingConsent.md, "EVM consent names one registered deployment, the authorized claim and an expected version"
import { describe, expect, it } from "vitest";
import { isUint64Decimal } from "../src/bindingConsent/eip712.ts";

describe("uint64 decimal", () => {
  it("accepts 20-digit values up to the uint64 maximum", () => {
    expect(isUint64Decimal("10000000000000000000")).toBe(true);
    expect(isUint64Decimal("18446744073709551615")).toBe(true);
    expect(isUint64Decimal("0")).toBe(true);
  });

  it("still refuses values past the maximum and non-canonical spellings", () => {
    expect(isUint64Decimal("18446744073709551616")).toBe(false);
    expect(isUint64Decimal("99999999999999999999")).toBe(false);
    expect(isUint64Decimal("01")).toBe(false);
    expect(isUint64Decimal("")).toBe(false);
    expect(isUint64Decimal("12a")).toBe(false);
  });
});
