// @vitest-environment happy-dom
// spec/frontend/recordPages.md, "Story: Read the public record and published payout receipts without mistaking failure for an empty record"
import { describe, expect, it } from "vitest";
import { receiptDay, receiptMonthName } from "../src/screens/public/ReceiptsPage.tsx";

describe("a receipt month or day that is not a real calendar date", () => {
  it("shows an unreal receipt month as written instead of Invalid Date", () => {
    expect(receiptMonthName("2026-13")).toBe("2026-13");
    expect(receiptMonthName("2026-00")).toBe("2026-00");
    expect(receiptMonthName("not-a-month")).toBe("not-a-month");
  });

  it("shows a nonexistent receipt day as written instead of rolling into the next month", () => {
    expect(receiptDay("2026-02-31T00:00:00.000Z")).toBe("2026-02-31T00:00:00.000Z");
    expect(receiptDay("2026-02-29")).toBe("2026-02-29");
    expect(receiptDay("2026-12-02T25:00:00.000Z")).toBe("2026-12-02T25:00:00.000Z");
    expect(receiptDay("not-a-date")).toBe("not-a-date");
  });

  it("still formats real receipt months and days", () => {
    expect(receiptMonthName("2026-11")).toBe("November 2026");
    expect(receiptDay("2026-12-02T00:00:00.000Z")).toBe("2 December 2026");
    expect(receiptDay("2024-02-29")).toBe("29 February 2024");
  });
});
