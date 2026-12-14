// spec/backend/identity.md, "At most one poll receives the flow's identity"
import { describe, expect, it } from "vitest";
import { identityPollDelay } from "../src/session/identityPoll.ts";

describe("identityPollDelay", () => {
  it("waits the interval, capped by what remains", () => {
    expect(identityPollDelay(5, 20000)).toBe(5000);
    expect(identityPollDelay(5, 3000)).toBe(3000);
  });

  it("never waits past the cap or below zero on unmeasurable input", () => {
    expect(identityPollDelay(NaN, 20000)).toBe(0);
    expect(identityPollDelay(5, NaN)).toBe(0);
    expect(identityPollDelay(Infinity, Infinity)).toBe(0);
    expect(identityPollDelay(100, 200000)).toBe(10000);
    expect(identityPollDelay(-1, 5000)).toBe(0);
    expect(identityPollDelay(5, -100)).toBe(0);
  });
});
