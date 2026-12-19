// spec/settlement/signer.md, "Each service key permits only its named operations, and only the approved exceptions move funds"; spec/fees/runtime.md, "Signing needs a live mode and owner-verified readiness for the exact wallet"
import { ed25519 } from "@noble/curves/ed25519.js";
import { describe, expect, it } from "vitest";
import { controlsWallet, solanaKey } from "../src/signer/solanaKey.ts";

const seed = Uint8Array.from({ length: 32 }, (_unused, index) => index + 1);
const publicKey = ed25519.getPublicKey(seed);
const secretOf = (publicHalf: Uint8Array): string => JSON.stringify([...seed, ...publicHalf]);

describe("fees Solana keypair public half", () => {
  it("accepts a keypair whose public half is the seed's public key", () => {
    const key = solanaKey(secretOf(publicKey));
    expect(key).toBeDefined();
    expect(key?.publicHalf).toBe(key?.address);
    expect(controlsWallet(secretOf(publicKey), key?.address ?? "")).toBe(true);
  });

  it("refuses a keypair whose public half names a different wallet", () => {
    const other = ed25519.getPublicKey(Uint8Array.from({ length: 32 }, () => 7));
    expect(solanaKey(secretOf(other))).toBeUndefined();
    expect(solanaKey(secretOf(new Uint8Array(32)))).toBeUndefined();
  });
});
