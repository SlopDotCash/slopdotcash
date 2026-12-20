import { describe, expect, it } from "vitest";
import { settableClock } from "../src/testing/clock.ts";

describe("settableClock fractional times", () => {
  it("keeps whole milliseconds so the nanosecond read never throws", () => {
    const clock = settableClock(1_000.9);
    expect(clock.now()).toBe(1_000);
    clock.advance(1.9);
    expect(clock.now()).toBe(1_001);
    clock.set(2_500.5);
    expect(clock.now()).toBe(2_500);
    clock.set(Number.NaN);
    expect(clock.now()).toBe(2_500);
    clock.advance(Number.POSITIVE_INFINITY);
    expect(clock.now()).toBe(2_500);
  });
});
