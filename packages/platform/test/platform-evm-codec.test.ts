import { assert, describe, it } from "@effect/vitest";
import { canonicalSignature, type Hex, recoverDigest } from "../src/chain/evmCodec.ts";

const curveOrderHex = "fffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141";
const halfOrderHex = "7fffffffffffffffffffffffffffffff5d576e7357a4501ddfe92f46681b20a0";
const aboveHalfOrderHex = "7fffffffffffffffffffffffffffffff5d576e7357a4501ddfe92f46681b20a1";
const maxRHex = "fffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364140";
const zeroScalar = "0".repeat(64);
const oneScalar = `${"0".repeat(63)}1`;

describe("canonicalSignature", () => {
  it('rejects zero and out-of-range secp256k1 r and s scalars while accepting canonical low-s encodings (spec/settlement/signer.md, "A bind transaction retires only after its revert is finalized at the canonical block")', () => {
    const validZeroBased = `0x${oneScalar}${halfOrderHex}00`;
    const validMaxR = `0x${maxRHex.toUpperCase()}${oneScalar}1C`;
    assert.deepStrictEqual(
      {
        zeroR: canonicalSignature(`0x${zeroScalar}${oneScalar}1b`),
        zeroS: canonicalSignature(`0x${oneScalar}${zeroScalar}1b`),
        bothZero: canonicalSignature(`0x${zeroScalar}${zeroScalar}1b`),
        rEqualsOrder: canonicalSignature(`0x${curveOrderHex}${oneScalar}1b`),
        rAboveOrder: canonicalSignature(`0x${"f".repeat(64)}${oneScalar}1b`),
        highS: canonicalSignature(`0x${oneScalar}${aboveHalfOrderHex}1b`),
        validZeroBased: canonicalSignature(validZeroBased),
        validMaxR: canonicalSignature(validMaxR),
      },
      {
        zeroR: undefined,
        zeroS: undefined,
        bothZero: undefined,
        rEqualsOrder: undefined,
        rAboveOrder: undefined,
        highS: undefined,
        validZeroBased: `0x${oneScalar}${halfOrderHex}1b`,
        validMaxR: `0x${maxRHex}${oneScalar}1c`,
      },
    );
  });
});

describe("recoverDigest", () => {
  it('recovers a canonical low-s signature and refuses its high-s malleation (spec/settlement/signer.md, "A bind transaction retires only after its revert is finalized at the canonical block")', () => {
    const digest: Hex = `0x${"0".repeat(63)}1`;
    const r = "f01d6b9018ab421dd410404cb869072065522bf85734008f105cf385a023a80f";
    const lowS = `0x${r}01c8382f853cf5d81aaa165c1edf2e7e43279da78c0c92c2d01ce4283c5c5dcd1c`;
    const highS = `0x${r}fe37c7d07ac30a27e555e9a3e120d18077873f3f233c0d78efb57a6493d9e3741b`;
    assert.notStrictEqual(recoverDigest(digest, lowS), undefined);
    assert.strictEqual(recoverDigest(digest, highS), undefined);
  });
});
