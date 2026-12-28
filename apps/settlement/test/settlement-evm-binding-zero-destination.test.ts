// spec/settlement/escrow.md, "Anyone may pay a matured award; net goes to the destination and the fee accrues"
import { assert, describe, it } from "@effect/vitest";
import { decodeBinding } from "../src/chain/evm/abi.ts";

const word = (value: bigint) => value.toString(16).padStart(64, "0");
const binding = (destination: bigint, version: bigint) =>
  `0x${word(destination)}${word(version)}${word(0xaan)}${word(1000n)}${word(0n)}`;

describe("evm wallet binding destination", () => {
  it('refuses a versioned binding naming the zero address (spec/settlement/escrow.md, "Anyone may pay a matured award; net goes to the destination and the fee accrues")', () => {
    assert.strictEqual(decodeBinding(binding(0n, 1n)), undefined);
  });

  it('keeps a versioned binding naming a wallet (spec/settlement/escrow.md, "Anyone may pay a matured award; net goes to the destination and the fee accrues")', () => {
    assert.strictEqual(decodeBinding(binding(0xbeefn, 1n))?.destination, "0x000000000000000000000000000000000000beef");
  });

  it('keeps the empty version-0 binding readable (spec/settlement/escrow.md, "Anyone may pay a matured award; net goes to the destination and the fee accrues")', () => {
    assert.strictEqual(decodeBinding(binding(0n, 0n))?.version, 0n);
  });
});
