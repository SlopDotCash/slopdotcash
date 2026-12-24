import { describe, expect, it } from "vitest";
import { awardStatus } from "../src/screens/payouts/status.ts";

const status = (state: string) => awardStatus({ state } as never);

describe("an award state recorded with underscores or spaces", () => {
  it("still reads by its state", () => {
    expect(status("awaiting_reservation")).toEqual(status("awaiting-reservation"));
    expect(status("Awaiting Reservation").title).toBe("Approved, awaiting reservation");
    expect(status("underfunded").title).toBe("Approved, underfunded");
    expect(status("conflict").title).toBe("Approved, conflict: cannot be reserved");
    expect(status("something-else").title).toBe("something-else");
  });
});
