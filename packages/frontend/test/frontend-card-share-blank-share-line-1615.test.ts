// spec/frontend/views.md, "A published maintainer share shows this month's share, and next month's while a change waits"
import { describe, expect, it } from "vitest";
import { cardShare, type ListedProject } from "../src/screens/home/listing.ts";
const funding = { read: "PoolStale", monthlyPool: true, period: 202612, amount: [10], priorAmount: [0], priorPending: false, freeNow: [0], monthStartRead: false, freeAtStart: [0], withdrawnSince: false, pledgeSupport: false, pledged: [0] };
const shareOf = (shareLine?: string) => cardShare({ funding, shareLine } as unknown as ListedProject);
describe("card maintainer share line", () => {
  it("adds no line for a blank share line", () => {
    expect(shareOf("   ")).toBeUndefined();
    expect(shareOf("")).toBeUndefined();
    expect(shareOf(" Maintainer share 10% ")).toBe("Maintainer share 10%");
  });
  it("still shows an ordinary share line as before", () => {
    expect(shareOf("Maintainer share 10%")).toBe("Maintainer share 10%");
    expect(shareOf()).toBeUndefined();
  });
});
