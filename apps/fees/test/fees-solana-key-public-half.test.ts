// spec/fees/runtime.md, "Signing needs a live mode and owner-verified readiness for the exact wallet"
import { base58 } from "@scure/base";
import { describe, expect, it } from "vitest";
import { solanaKey, solanaSeedKey } from "../src/signer/solanaKey.ts";
describe("solana key public half", () => {
  it("a secret whose public half is another key is refused", () => {
    expect(solanaKey(JSON.stringify(new Array(64).fill(0)))).toBeUndefined();
  });
  it("a matching secret still reads as its key", () => {
    const seed = new Uint8Array(32).fill(7);
    const derived = solanaSeedKey(seed);
    const secret = JSON.stringify([...seed, ...base58.decode(derived?.address ?? "")]);
    expect(solanaKey(secret)?.address).toBe(derived?.address);
    expect(solanaKey(secret)?.publicHalf).toBe(derived?.address);
  });
});
