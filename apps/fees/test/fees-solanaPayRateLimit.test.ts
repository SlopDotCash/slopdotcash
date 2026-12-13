// spec/fees/submissionFeeDeposits.md, "A deposit pays its pull request only when it meets every term, and only one deposit pays it"
import { describe, expect, it } from "vitest";
import { solanaPayRateLimiter } from "../src/submissionFee/solanaPay.vibe";

describe("Solana submission fee rate limiter (spec/fees/submissionFeeDeposits.md, \"A deposit pays its pull request only when it meets every term, and only one deposit pays it\")", () => {
  it("keeps the address limit inside its minute and releases it in the next", () => {
    const limiter = solanaPayRateLimiter();
    for (let attempt = 0; attempt < 20; attempt += 1) {
      expect(limiter.retryAfter("203.0.113.7", 5150, 7, 0)).toBe(0);
    }
    expect(limiter.retryAfter("203.0.113.7", 5150, 7, 0)).toBe(60);
    expect(limiter.retryAfter("203.0.113.7", 5150, 7, 60_000)).toBe(0);
  });

  it("does not retain a bucket for every address and item it has ever seen", () => {
    const limiter = solanaPayRateLimiter();
    for (let window = 0; window < 100; window += 1) {
      const now = window * 60_000;
      for (let attempt = 0; attempt < 120; attempt += 1) {
        const ip = `198.51.100.${Math.floor(attempt / 20)}`;
        expect(limiter.retryAfter(ip, 5150, window * 120 + attempt + 1, now)).toBe(0);
      }
    }
    expect(limiter.tracked()).toBeLessThanOrEqual(10_000);
  });

  it("keeps a live address limit when the bucket cap sweeps expired buckets", () => {
    const limiter = solanaPayRateLimiter();
    for (let window = 0; window < 83; window += 1) {
      const now = window * 60_000;
      for (let attempt = 0; attempt < 120; attempt += 1) {
        const ip = `198.51.100.${Math.floor(attempt / 20)}`;
        expect(limiter.retryAfter(ip, 5150, window * 120 + attempt + 1, now)).toBe(0);
      }
    }
    const now = 83 * 60_000;
    for (let attempt = 0; attempt < 20; attempt += 1) {
      expect(limiter.retryAfter("203.0.113.9", 5150, 999001, now)).toBe(0);
    }
    for (let extra = 0; extra < 16; extra += 1) {
      expect(limiter.retryAfter(`198.51.101.${extra}`, 5150, 999100 + extra, now)).toBe(0);
    }
    expect(limiter.retryAfter("198.51.102.1", 5150, 999200, now)).toBe(0);
    expect(limiter.tracked()).toBeLessThanOrEqual(10_000);
    expect(limiter.retryAfter("203.0.113.9", 5150, 999001, now)).toBe(60);
  });
});
