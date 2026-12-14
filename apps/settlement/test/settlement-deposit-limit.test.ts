// spec/settlement/prizePots.md, "Deposit steps are limited for each caller address"
import { describe, expect, it } from "vitest";
import { depositLimiter } from "../src/prizes/depositLimit.ts";

const citation = 'spec/settlement/prizePots.md, "Deposit steps are limited for each caller address"';

describe(`deposit step limit (${citation})`, () => {
  it("counts a refused request toward the caller's limit", () => {
    const limiter = depositLimiter(20, 600, 10_000);
    for (let attempt = 0; attempt < 20; attempt += 1) expect(limiter.admit("203.0.113.9", 1_000)).toBe(true);
    expect(limiter.admit("203.0.113.9", 1_599)).toBe(false);
    for (let attempt = 0; attempt < 19; attempt += 1) expect(limiter.admit("203.0.113.9", 1_600)).toBe(true);
    expect(limiter.admit("203.0.113.9", 1_600)).toBe(false);
  });

  it("keeps other callers apart and expires the window", () => {
    const limiter = depositLimiter(2, 600, 10_000);
    expect(limiter.admit("a", 0)).toBe(true);
    expect(limiter.admit("a", 0)).toBe(true);
    expect(limiter.admit("a", 0)).toBe(false);
    expect(limiter.admit("b", 0)).toBe(true);
    expect(limiter.admit("a", 601)).toBe(true);
  });
});
