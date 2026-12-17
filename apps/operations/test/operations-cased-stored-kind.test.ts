import { describe, expect, it } from "vitest";
import { kindOfStored } from "../src/notifications/kinds.ts";
describe("cased stored kind", () => {
  it("a cased stored kind still names its notification", () => {
    expect(kindOfStored(" Payment_Paid ")).toBe("PaymentPaid");
    expect(kindOfStored("payment_paid")).toBe("PaymentPaid");
    expect(kindOfStored("unknown_kind")).toBe("TraceLicensingAvailable");
  });
});
