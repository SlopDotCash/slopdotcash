// spec/settlement/signer.md, "Both possible winners stay retained"
import { describe, expect, it } from "vitest";
import { messageOf } from "../src/journalEngine.ts";

describe("journal failure message", () => {
  it("names an error when the failure carries no printable message", () => {
    expect(messageOf(new Error("   "))).toBe("unknown error");
    expect(messageOf("")).toBe("unknown error");
    expect(messageOf(Object.create(null))).toBe("unknown error");
    expect(messageOf(new Error("disk full"))).toBe("disk full");
    expect(messageOf("locked")).toBe("locked");
  });
});
