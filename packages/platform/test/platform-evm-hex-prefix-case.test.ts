// spec/settlement/signer.md, "A bind transaction retires only after its revert is finalized at the canonical block"
import { assert, describe, it } from "@effect/vitest";
import { canonicalSignature, checksum, hash32, hexData, quantity } from "../src/chain/evmCodec.ts";

const citation =
  'spec/settlement/signer.md, "A bind transaction retires only after its revert is finalized at the canonical block"';
const oneScalar = `${"0".repeat(63)}1`;

describe("evm hex prefix case", () => {
  it(`reads a 0X-prefixed quantity, hash, data, address and signature (${citation})`, () => {
    assert.deepStrictEqual(
      {
        quantity: quantity("0Xff"),
        leadingZero: quantity("0X0ff"),
        hash: hash32(`0X${"AB".repeat(32)}`),
        data: hexData("0XAB"),
        oddData: hexData("0XABC"),
        address: checksum(`0X${"ab".repeat(20)}`),
        signature: canonicalSignature(`0X${oneScalar}${oneScalar}1b`),
        noPrefix: quantity("ff"),
      },
      {
        quantity: 255n,
        leadingZero: undefined,
        hash: `0x${"ab".repeat(32)}`,
        data: "0xab",
        oddData: undefined,
        address: checksum(`0x${"ab".repeat(20)}`),
        signature: `0x${oneScalar}${oneScalar}1b`,
        noPrefix: undefined,
      },
    );
  });
});
