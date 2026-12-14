// spec: spec/security/intake.md, "A new attempt binds authenticated identity, passes admission and keeps its idempotency key"
import { describe, expect, it } from "vitest";
import { retryAfterSeconds } from "../src/intake/attempt.vibe";

const now = 1_800_000_000_000;

describe("retryAfterSeconds", () => {
  it("waits until the oldest of ten admissions leaves the hour", () => {
    expect(retryAfterSeconds(Array.from({ length: 10 }, () => now - 3_599_000), now)).toBe(1);
    expect(retryAfterSeconds(Array.from({ length: 10 }, () => now), now)).toBe(3600);
  });

  it("never answers beyond the window or with a non-finite delay", () => {
    expect(retryAfterSeconds(Array.from({ length: 10 }, () => now + 7_200_000), now)).toBe(3600);
    expect(retryAfterSeconds([...Array.from({ length: 9 }, () => now), Number.NaN], now)).toBe(3600);
    expect(retryAfterSeconds(Array.from({ length: 10 }, () => Number.POSITIVE_INFINITY), now)).toBe(3600);
  });
});
