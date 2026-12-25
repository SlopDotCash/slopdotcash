// spec/operations/notifications.md, "A replay of the same source change and recipient adds nothing"
import { describe, expect, it } from "vitest";
import { isStoredKind, kindOfStored } from "../src/notifications/kinds.ts";

describe("stored notification kind reading", () => {
  it("reads a kind recorded with hyphens, capitals, or padding", () => {
    expect(isStoredKind(" Payment-Paid ")).toBe(true);
    expect(isStoredKind("PROJECT_BANNED")).toBe(true);
    expect(kindOfStored(" payment-paid ")).toBe("PaymentPaid");
    expect(kindOfStored("Human-Check-Update")).toBe("HumanCheckUpdate");
    expect(isStoredKind("bogus-kind")).toBe(false);
    expect(kindOfStored("trace_licensing_available")).toBe("TraceLicensingAvailable");
  });
});
