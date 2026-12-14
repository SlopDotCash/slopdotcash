// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { callTimeoutMs } from "../src/scanner/review/batches.ts";

describe("callTimeoutMs", () => {
  it("grows from the base timeout to the ceiling", () => {
    expect(callTimeoutMs(0)).toBe(120_000);
    expect(callTimeoutMs(60_000)).toBe(180_000);
    expect(callTimeoutMs(10_000_000)).toBe(600_000);
    expect(callTimeoutMs(Number.POSITIVE_INFINITY)).toBe(600_000);
  });

  it("never returns a non-finite or below-base timeout", () => {
    expect(callTimeoutMs(Number.NaN)).toBe(120_000);
    expect(callTimeoutMs(Number.NEGATIVE_INFINITY)).toBe(120_000);
    expect(callTimeoutMs(-1_000_000)).toBe(120_000);
  });
});
