// spec/backend/identity.md, "Time advances and the hourly job removes only expired rows"
import { Clock, Effect } from "effect";
import { describe, expect, it } from "vitest";
import { settableClock } from "../src/testing/clock.ts";

describe("settableClock", () => {
  it("reads whole milliseconds after a fractional advance", async () => {
    const clock = settableClock(1000);
    clock.advance(0.5);
    expect(clock.now()).toBe(1000);
    await expect(Effect.runPromise(Clock.currentTimeNanos.pipe(Effect.provide(clock.layer)))).resolves.toBe(1_000_000_000n);
    clock.advance(0.5);
    expect(clock.now()).toBe(1001);
  });

  it("keeps its time through a non-finite set or advance", () => {
    const clock = settableClock(1000);
    clock.set(Number.NaN);
    clock.advance(Number.POSITIVE_INFINITY);
    expect(clock.now()).toBe(1000);
    expect(settableClock(Number.NaN).now()).toBe(0);
  });
});
