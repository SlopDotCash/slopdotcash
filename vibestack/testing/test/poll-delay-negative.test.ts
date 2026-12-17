import { describe, expect, it } from "vitest";
import { pollDelay } from "../../memory.ts";

describe("pollDelay", () => {
  it("never returns a negative or NaN wait", () => {
    expect(pollDelay(-100)).toBe(500);
    expect(pollDelay(Number.NaN)).toBe(500);
  });
  it("still backs off with more waiters, capped", () => {
    expect(pollDelay(0)).toBe(500);
    expect(pollDelay(10)).toBe(1000);
    expect(pollDelay(1000)).toBe(5000);
  });
});
