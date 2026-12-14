// spec/backend/identity.md, "At most one poll receives the flow's identity"
import { describe, expect, it } from "vitest";
import { identityPollDelay } from "../src/session/identityPoll.ts";

describe("identity poll delay", () => {
  it("a non-finite interval or remaining time still gives a bounded delay", () => {
    expect(identityPollDelay(5, Number.NaN)).toBe(5000);
    expect(identityPollDelay(Number.NaN, 60_000)).toBe(1000);
    expect(identityPollDelay(Number.POSITIVE_INFINITY, 60_000)).toBe(10_000);
    expect(identityPollDelay(5, Number.POSITIVE_INFINITY)).toBe(5000);
    expect(identityPollDelay(5, Number.NEGATIVE_INFINITY)).toBe(5000);
  });

  it("finite inputs keep the interval bounded by the remaining time", () => {
    expect(identityPollDelay(5, 3000)).toBe(3000);
    expect(identityPollDelay(5, 60_000)).toBe(5000);
    expect(identityPollDelay(5, -5)).toBe(-5);
  });
});
