// spec/settlement/ownerTransactions.md, "Only the exact finalized submitted transaction completes the request"
import { describe, expect, it } from "vitest";
import { settled } from "../src/wallets/owner/ownerDecisions.ts";

describe("settled recording spelling", () => {
  it("settles a padded receipt status the same as an ordinary one", () => {
    expect(settled(true, true, true, " Success " as never)).toBe("finalized");
    expect(settled(true, true, true, "REVERTED" as never)).toBe("failed");
    expect(settled(true, false, true, " success " as never)).toBe("included");
    expect(settled(true, false, true, " reverted " as never)).toBe("pending");
    expect(settled(false, true, true, " success " as never)).toBe("notCanonical");
    expect(settled(true, true, true, " other " as never)).toBe("unknownStatus");
    expect(settled(true, true, true, " " as never)).toBe("unknownStatus");
  });
});
