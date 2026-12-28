// @vitest-environment happy-dom
// spec/frontend/monthLock.md, "A review runs the lock refusals against the card's own read, and only the owner's accepted review can be sent"; spec/frontend/monthLock.md, "The card appears only once the finalized read shows pledge support"
import { describe, expect, it } from "vitest";
import { lockReviewKey } from "../src/screens/funding/vault/VaultMonthLock.tsx";

describe("vault lock review facts", () => {
  it("tags a review with the read it ran against, so a free-balance read turning unreadable hides the confirm (spec/frontend/monthLock.md, \"A review runs the lock refusals against the card's own read, and only the owner's accepted review can be sent\")", () => {
    const reviewed = lockReviewKey("100,500", 100n, "0xabc");
    expect(lockReviewKey("100,none", 100n, "0xabc")).not.toBe(reviewed);
    expect(lockReviewKey("100,500", 200n, "0xabc")).not.toBe(reviewed);
    expect(lockReviewKey("100,500", 100n, "0xdef")).not.toBe(reviewed);
    expect(lockReviewKey("100,500", 100n, "0xabc")).toBe(reviewed);
  });
});
