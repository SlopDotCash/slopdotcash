// spec/frontend/projections.md, "Award, funding and settlement status are independent facts"
import { describe, expect, it } from "vitest";
import { allocationDisplayFor, allocationDisplays } from "../src/kernels/disposition.ts";

describe("allocation phase recording spelling", () => {
  it("names a padded allocation phase the same as an ordinary one", () => {
    expect(allocationDisplayFor(" awaiting_wallet ")).toEqual(allocationDisplays.AwaitingWallet);
    expect(allocationDisplayFor("SENT")).toEqual(allocationDisplays.Sent);
    expect(allocationDisplayFor(" Scheduled ")).toEqual(allocationDisplays.Scheduled);
  });

  it("still names an ordinary allocation phase as before", () => {
    expect(allocationDisplayFor("Unclaimed")).toEqual(allocationDisplays.Unclaimed);
    expect(allocationDisplayFor("mystery")).toBeUndefined();
    expect(allocationDisplayFor("")).toBeUndefined();
  });
});
