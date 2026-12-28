// spec/slopbot/cardPages.md, "Settings shows the saved card, its charges and one refund, and warns before a removal that would lock the person out"
import { describe, expect, it } from "vitest";
import { dollars, price } from "../src/screens/cards/money.ts";

describe("frontend card money", () => {
  it("shows no amount for minor units that cannot be a charge", () => {
    expect(dollars(Number.NaN)).toBe("—");
    expect(dollars(-500)).toBe("—");
    expect(dollars(150.5)).toBe("—");
    expect(price(Number.POSITIVE_INFINITY)).toBe("—");
    expect(price(2 ** 53)).toBe("—");
  });
  it("still shows ordinary charges, grouped", () => {
    expect(price(0)).toBe("$0");
    expect(price(500)).toBe("$5");
    expect(dollars(500)).toBe("$5.00");
    expect(price(1050)).toBe("$10.50");
    expect(dollars(123456789)).toBe("$1,234,567.89");
    expect(price(123456700)).toBe("$1,234,567");
  });
});
