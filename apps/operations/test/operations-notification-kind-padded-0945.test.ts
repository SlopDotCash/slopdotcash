// spec/operations/notifications.md, "A replay of the same source change and recipient adds nothing"
import { describe, expect, it } from "vitest";
import { isStoredKind, kindOfStored } from "../src/notifications/kinds.ts";

describe("stored notification kind reading", () => {
  it("reads a padded stored kind as its kind", () => {
    expect(isStoredKind(" payment_paid ")).toBe(true);
    expect(kindOfStored(" payment_paid ")).toBe("PaymentPaid");
    expect(kindOfStored(" trace_licensing_available ")).toBe("TraceLicensingAvailable");
    expect(isStoredKind(" bogus_kind ")).toBe(false);
  });
});
