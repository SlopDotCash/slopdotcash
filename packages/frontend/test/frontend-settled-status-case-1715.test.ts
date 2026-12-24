import { describe, expect, it } from "vitest";
import { settled } from "../src/wallets/owner/ownerDecisions.ts";

describe("a receipt status recorded in another spelling", () => {
  it("still finalizes, fails and includes on the recorded word", () => {
    expect(settled(true, true, true, " Success " as never)).toBe("finalized");
    expect(settled(true, true, true, "REVERTED" as never)).toBe("failed");
    expect(settled(true, false, false, "Success" as never)).toBe("included");
  });
  it("still reads an unrecognised status as unknown", () => {
    expect(settled(true, true, true, "other")).toBe("unknownStatus");
    expect(settled(true, true, true, "success")).toBe("finalized");
    expect(settled(false, true, true, "success")).toBe("notCanonical");
  });
});
