// spec/slopbot/cardPages.md, "The card page sends only the author of a standing ask to Stripe, and says what the service knows now"
import { describe, expect, it } from "vitest";
import { cardCloseAhead } from "../src/screens/cards/text.ts";

const nowMs = Date.parse("2026-12-26T00:00:00.000Z");

describe("card close day", () => {
  it("names a future close on a day that exists, leap day included", () => {
    expect(cardCloseAhead("2027-01-10T00:00:00.000Z", nowMs)).toBe("2027-01-10T00:00:00.000Z");
    expect(cardCloseAhead("2024-02-29T00:00:00.000Z", Date.parse("2024-02-28T00:00:00.000Z"))).toBe("2024-02-29T00:00:00.000Z");
    expect(cardCloseAhead("2026-12-10T00:00:00.000Z", nowMs)).toBeNull();
    expect(cardCloseAhead(null, nowMs)).toBeNull();
  });

  it("names no close date on a day that does not exist", () => {
    for (const iso of ["2027-02-30T00:00:00.000Z", "2027-04-31T00:00:00.000Z", "2027-02-29T00:00:00.000Z"]) {
      expect(cardCloseAhead(iso, nowMs)).toBeNull();
    }
  });
});
