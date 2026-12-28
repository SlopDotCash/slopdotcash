// spec/settlement/prizeSigner.md, "Story: Sign a ready prize award list once"
import { assert, describe, it } from "@effect/vitest";
import type { Hex } from "../src/chain/evm/abi.ts";
import { decodePayableBinding } from "../src/chain/evm/prizeState.ts";

const word = (value: string) => value.padStart(64, "0");
const binding = (destination: string, version: bigint) => `0x${word(destination)}${word(version.toString(16))}` as Hex;
const ZERO = "0".repeat(40);
const WALLET = "1111111111111111111111111111111111111111";

describe("evm prize payable binding destination", () => {
  it('refuses a versioned payable binding naming the zero address (spec/settlement/prizeSigner.md, "Story: Sign a ready prize award list once")', () => {
    assert.strictEqual(decodePayableBinding(binding(ZERO, 1n)), undefined);
  });

  it('keeps a versioned payable binding naming a wallet (spec/settlement/prizeSigner.md, "Story: Sign a ready prize award list once")', () => {
    assert.deepStrictEqual(decodePayableBinding(binding(WALLET, 1n)), { destination: `0x${WALLET}`, version: 1n });
  });

  it('keeps the empty version-zero binding readable (spec/settlement/prizeSigner.md, "Story: Sign a ready prize award list once")', () => {
    assert.deepStrictEqual(decodePayableBinding(binding(ZERO, 0n)), { destination: `0x${ZERO}`, version: 0n });
  });
});
