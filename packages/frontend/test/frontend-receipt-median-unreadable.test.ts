// spec/frontend/recordPages.md, "Story: Read the public record and published payout receipts without mistaking failure for an empty record"
import { describe, expect, it } from "vitest";
import { hours } from "../src/screens/public/ReceiptsPage.tsx";
describe("receipt median unreadable", () => {
  it("an impossible median merge time reads as unreadable, not under an hour", () => {
    expect(hours(-2)).toBe("an unreadable time");
    expect(hours(Number.NaN)).toBe("an unreadable time");
    expect(hours(Number.POSITIVE_INFINITY)).toBe("an unreadable time");
  });
  it("ordinary medians keep their reading", () => {
    expect(hours(0.5)).toBe("under an hour");
    expect(hours(2)).toBe("2 hours");
    expect(hours(72)).toBe("3 days");
  });
});
