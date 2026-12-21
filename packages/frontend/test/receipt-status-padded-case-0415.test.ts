// spec/settlement/ownerTransactions.md, "Only the exact finalized submitted transaction completes the request"
import { describe, expect, it } from "vitest";
import { settled } from "../src/wallets/owner/ownerDecisions.ts";

describe("receipt status recording spelling", () => {
  it("reads a padded status the same as an ordinary one", () => {
    expect(settled(true, true, true, " Success " as never)).toBe("finalized");
    expect(settled(true, true, true, "success")).toBe("finalized");
    expect(settled(true, true, true, " Reverted " as never)).toBe("failed");
    expect(settled(true, false, true, " SUCCESS " as never)).toBe("included");
  });

  it("still leaves an unknown or non-canonical receipt unsettled", () => {
    expect(settled(true, true, true, "other")).toBe("unknownStatus");
    expect(settled(false, false, true, " Success " as never)).toBe("pending");
  });
});
