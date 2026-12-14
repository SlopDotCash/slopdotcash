// spec/settlement/vaultSnapshots.md, "Retry recognizes the exact creation transaction before checking a revision"
import { describe, expect, it } from "vitest";
import { creationOf } from "../src/chain/evm/creation.ts";

const owner = "0x1111111111111111111111111111111111111111";
const asset = "0x2222222222222222222222222222222222222222";
const zero = "0x0000000000000000000000000000000000000000";
const digest = "33".repeat(32);
const terms = { owner, asset, projectDigest: digest, bounty: false, monthlyCap: 1n, automatic: false };

describe("vault creation terms", () => {
  it("refuses a zero owner, asset or project", () => {
    expect(creationOf({ ...terms, owner: zero })).toBeUndefined();
    expect(creationOf({ ...terms, asset: zero })).toBeUndefined();
    expect(creationOf({ ...terms, projectDigest: "00".repeat(32) })).toBeUndefined();
    expect(creationOf(terms)?.purpose).toBe("OrdinaryPurpose");
  });
});
