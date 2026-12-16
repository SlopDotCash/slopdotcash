import { describe, expect, it } from "vitest";
import { settableClock } from "../src/testing/clock.ts";
describe("settable clock millis", () => {
  it("keeps whole finite millis", () => {
    const clock = settableClock(1000.9);
    expect(clock.now()).toBe(1000);
    clock.advance(250.5);
    expect(clock.now()).toBe(1250);
    clock.set(Number.NaN);
    clock.advance(Number.POSITIVE_INFINITY);
    expect(clock.now()).toBe(1250);
    expect(settableClock(Number.NaN).now()).toBe(0);
  });
  it("ordinary set and advance still work", () => {
    const clock = settableClock(1000);
    clock.advance(500);
    expect(clock.now()).toBe(1500);
    clock.set(2000);
    expect(clock.now()).toBe(2000);
  });
});
