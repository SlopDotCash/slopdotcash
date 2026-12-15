import { assert, describe, it } from "@effect/vitest";
import { settableClock } from "../src/testing/clock.ts";

describe("settableClock", () => {
  it("a settable clock given fractional milliseconds still names whole milliseconds", () => {
    const clock = settableClock(1.9);
    assert.strictEqual(clock.now(), 1);
    clock.advance(2.9);
    assert.strictEqual(clock.now(), 4);
    clock.set(5.9);
    assert.strictEqual(clock.now(), 5);
  });

  it("fractional advances accumulate across calls", () => {
    const clock = settableClock(0);
    clock.advance(0.6);
    assert.strictEqual(clock.now(), 0);
    clock.advance(0.6);
    assert.strictEqual(clock.now(), 1);
  });
});
