// spec/settlement/signer.md, "Each service key permits only its named operations, and only the approved exceptions move funds"
import { base58 } from "@scure/base";
import { describe, expect, it } from "vitest";
import { solanaKey, solanaSeedKey } from "../src/signer/solanaKey.ts";

describe("solanaKey", () => {
  it("refuses a 64-byte secret whose public half is not the public key of its seed", () => {
    const seed = Uint8Array.from({ length: 32 }, (_, index) => index + 1);
    const derived = solanaSeedKey(seed);
    if (derived === undefined) throw new Error("seed key should derive");
    const mismatched = JSON.stringify([...seed, ...new Uint8Array(32)]);
    expect(solanaKey(mismatched)).toBeUndefined();
    const matched = JSON.stringify([...seed, ...base58.decode(derived.address)]);
    expect(solanaKey(matched)?.address).toBe(derived.address);
    expect(solanaKey(matched)?.publicHalf).toBe(derived.address);
  });
});
