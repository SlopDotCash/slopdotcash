// spec/backend/bindingConsent.md, "EVM consent names one registered deployment, the authorized claim and an expected version"
import { describe, expect, it } from "vitest";
import { isUint64Decimal } from "../src/bindingConsent/eip712.ts";

describe("binding consent uint64 decimal", () => {
  it("accepts the whole uint64 range, including its 20-digit top end", () => {
    expect(isUint64Decimal("0")).toBe(true);
    expect(isUint64Decimal("9999999999999999999")).toBe(true);
    expect(isUint64Decimal("10000000000000000000")).toBe(true);
    expect(isUint64Decimal("18446744073709551615")).toBe(true);
  });

  it("rejects past the uint64 maximum and non-canonical spellings", () => {
    expect(isUint64Decimal("18446744073709551616")).toBe(false);
    expect(isUint64Decimal("99999999999999999999")).toBe(false);
    expect(isUint64Decimal("01")).toBe(false);
    expect(isUint64Decimal("")).toBe(false);
    expect(isUint64Decimal(" 1")).toBe(false);
    expect(isUint64Decimal("1e3")).toBe(false);
    expect(isUint64Decimal("-1")).toBe(false);
  });
});
