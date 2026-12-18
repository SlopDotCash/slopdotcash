// spec/backend/identity.md, "Time advances and the hourly job removes only expired rows"
import { describe, expect, it } from "vitest";
import { settableClock } from "../src/testing/clock.ts";

describe("settable clock whole milliseconds", () => {
  it("keeps whole milliseconds from a fractional start, set, and advance", () => {
    const clock = settableClock(1.9);
    expect(clock.now()).toBe(1);
    clock.advance(2.9);
    expect(clock.now()).toBe(3);
    clock.set(5_000.7);
    expect(clock.now()).toBe(5_000);
  });

  it("does not let an unreadable time poison the clock", () => {
    const clock = settableClock(Number.NaN);
    expect(clock.now()).toBe(0);
    clock.advance(Number.POSITIVE_INFINITY);
    expect(clock.now()).toBe(0);
    clock.set(1_000);
    clock.advance(Number.NaN);
    expect(clock.now()).toBe(1_000);
  });
});
