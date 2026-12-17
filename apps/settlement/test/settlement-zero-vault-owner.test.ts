import { describe, expect, it } from "vitest";
import { creationOf } from "../src/chain/evm/creation.ts";
describe("zero vault owner", () => {
  it("a zero owner names no vault creation", () => {
    const zero = "0x0000000000000000000000000000000000000000";
    const terms = { projectDigest: "11".repeat(32), asset: zero, bounty: false, monthlyCap: 1n, automatic: false };
    expect(creationOf({ ...terms, owner: zero })).toBeUndefined();
    expect(creationOf({ ...terms, owner: "0x1111111111111111111111111111111111111111" })).toBeDefined();
  });
});
