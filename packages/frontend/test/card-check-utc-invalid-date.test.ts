// spec/slopbot/cardPages.md, "Settings shows the saved card, its charges and one refund, and warns before a removal that would lock the person out"
import { describe, expect, it } from "vitest";
import { utc } from "../src/screens/cards/text.ts";
import { utcTime } from "../src/screens/checks/text.ts";

describe("card and check UTC dates", () => {
  it("does not roll an impossible calendar date into the next month", () => {
    expect(utc("2026-02-30T04:28:00.000Z")).toBe("2026-02-30T04:28:00.000Z");
    expect(utcTime("2026-04-31T04:28:00.000Z")).toBe("2026-04-31T04:28:00.000Z");
    expect(utc("2026-12-10T04:28:00")).toBe("2026-12-10T04:28:00");
  });

  it("still formats a stored instant in UTC", () => {
    expect(utc("2026-12-10T04:28:00.000Z")).toContain("Dec 10, 2026");
    expect(utcTime("2026-12-10T04:28:00.000Z")).toContain("Dec 10, 2026");
  });
});
