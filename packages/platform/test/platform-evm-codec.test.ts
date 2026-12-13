import { assert, describe, it } from "@effect/vitest";
import { canonicalSignature, countQuantity, quantity, toQuantity } from "../src/chain/evmCodec.ts";
import { treeSha } from "../src/testing/github/world.ts";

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

describe("toQuantity", () => {
  it('refuses negative quantities its own decoder would reject (spec/settlement/evmScan.md, "A run first authenticates the RPC chain, including for an empty page")', () => {
    assert.strictEqual(toQuantity(-1n), undefined);
    assert.strictEqual(toQuantity(0n), "0x0");
    assert.strictEqual(quantity(toQuantity(255n)), 255n);
    assert.strictEqual(countQuantity(255), "0xff");
    assert.strictEqual(countQuantity(-1), undefined);
    assert.strictEqual(countQuantity(1.5), undefined);
    assert.strictEqual(countQuantity(9007199254740992), undefined);
  });
});

describe("treeSha entry order", () => {
  it('hashes a tree whose names order differently by UTF-16 unit and by byte the way git does (spec/points/ingestion.md, "A read classifies each response and waits only for a rate limit, a retried page or a gateway error")', () => {
    const encoder = new TextEncoder();
    const files = new Map([
      ["\u{10000}", encoder.encode("\u{10000}")],
      ["\uE000", encoder.encode("\uE000")],
    ]);
    assert.strictEqual(treeSha(files), "85fb8167ac15df7dfe8cce9742deeef91fb28e80");
  });
});
