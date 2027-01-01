// spec/fees/submissionFeeDeposits.md, "A deposit pays its pull request only when it meets every term, and only one deposit pays it"
import { describe, expect, it } from "vitest";
import { createSolanaPayRateLimiter } from "../src/submissionFee/solanaPay.vibe";

const citation = 'spec/fees/submissionFeeDeposits.md, "A deposit pays its pull request only when it meets every term, and only one deposit pays it"';

describe("fees Solana pay rate limiter", () => {
  it(`a request refused by its address bucket does not spend the shared bucket (${citation})`, () => {
    const limiter = createSolanaPayRateLimiter();
    const now = 1_000_000;
    for (let pull = 1; pull <= 20; pull++) expect(limiter.retryAfter("1.1.1.1", 1, pull, now)).toBe(0);
    for (let pull = 100; pull < 200; pull++) expect(limiter.retryAfter("1.1.1.1", 1, pull, now)).toBeGreaterThan(0);
    expect(limiter.retryAfter("2.2.2.2", 2, 1, now)).toBe(0);
  });

  it(`expired buckets are swept instead of accumulating for the isolate's life (${citation})`, () => {
    const limiter = createSolanaPayRateLimiter();
    const now = 1_000_000;
    for (let window = 0; window < 3; window++)
      for (let i = 0; i < 120; i++) limiter.retryAfter(`10.${window}.${i}.1`, 3, i + 1, now + window * 61_000);
    expect(limiter.retryAfter("9.9.9.9", 3, 1, now + 4 * 61_000)).toBe(0);
    expect(limiter.size()).toBeLessThan(256);
  });
});
