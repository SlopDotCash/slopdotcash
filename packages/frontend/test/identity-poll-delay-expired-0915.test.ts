// spec/backend/identity.md, "At most one poll receives the flow's identity"
import { describe, expect, it } from "vitest";
import { identityPollDelay } from "../src/session/identityPoll.ts";

describe("identity poll delay", () => {
  it("waits the interval or the remaining time, whichever is sooner", () => {
    expect(identityPollDelay(5, 60_000)).toBe(5_000);
    expect(identityPollDelay(5, 1_500)).toBe(1_500);
  });

  it("waits no time once the remaining time has run out or is unreadable", () => {
    expect(identityPollDelay(5, 0)).toBe(0);
    expect(identityPollDelay(5, -1_000)).toBe(0);
    expect(identityPollDelay(5, Number.NaN)).toBe(0);
  });
});
