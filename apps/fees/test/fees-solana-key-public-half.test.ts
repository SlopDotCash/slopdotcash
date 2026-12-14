// spec/settlement/signer.md, "Each service key permits only its named operations, and only the approved exceptions move funds"
import { base58 } from "@scure/base";
import { describe, expect, it } from "vitest";
import { solanaKey, solanaSeedKey } from "../src/signer/solanaKey.ts";

describe("fees Solana signer key", () => {
  it("a Solana keypair whose public half is not its seed key is refused", () => {
    const seed = Uint8Array.from({ length: 32 }, (_, index) => index + 1);
    const derived = solanaSeedKey(seed);
    if (derived === undefined) throw new Error("seed key missing");
    const mismatched = JSON.stringify([...seed, ...new Uint8Array(32)]);
    expect(solanaKey(mismatched)).toBeUndefined();
    const matched = JSON.stringify([...seed, ...base58.decode(derived.address)]);
    expect(solanaKey(matched)?.address).toBe(derived.address);
  });
});
