import { describe, expect, it } from "vitest";
import { awardPresentation } from "../src/screens/funding/awards/month.ts";

const shown = (state: string) => awardPresentation(state as never);

describe("a monthly award recorded with underscores", () => {
  it("still shows its presentation", () => {
    expect(shown("awaiting_reservation").label).toBe("Approved: ready to reserve");
    expect(shown("Awaiting Reservation")).toEqual(shown("awaiting-reservation"));
    expect(shown("awaiting-reservation").label).toBe("Approved: ready to reserve");
    expect(shown("Underfunded").label).toBe("Underfunded");
    expect(shown("paid").label).toBe("Paid");
  });
});
