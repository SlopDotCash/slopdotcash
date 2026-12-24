import { describe, expect, it } from "vitest";
import { settableClock } from "../src/testing/clock.ts";

describe("a settable clock moved by an unusable time", () => {
  it("keeps whole milliseconds and ignores non-finite moves", () => {
    const clock = settableClock(1.9);
    expect(clock.now()).toBe(1);
    clock.advance(2.9);
    expect(clock.now()).toBe(3);
    clock.advance(Number.NaN);
    clock.set(Number.POSITIVE_INFINITY);
    expect(clock.now()).toBe(3);
    clock.set(10.7);
    expect(clock.now()).toBe(10);
  });
  it("still moves by ordinary whole milliseconds", () => {
    const clock = settableClock(1000);
    clock.advance(250);
    expect(clock.now()).toBe(1250);
    clock.set(2000);
    expect(clock.now()).toBe(2000);
  });
});
