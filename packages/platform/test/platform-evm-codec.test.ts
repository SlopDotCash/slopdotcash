import { assert, describe, it } from "@effect/vitest";
import { Request, Response } from "miniflare";
import { canonicalSignature, countQuantity, quantity, toQuantity } from "../src/chain/evmCodec.ts";
import { rpcFaults } from "../src/testing/chains/faults.ts";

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

describe("rpcFaults wrongChain", () => {
  it('passes a malformed chain answer through unchanged instead of throwing while rewriting it (spec/settlement/evmScan.md, "A run first authenticates the RPC chain, including for an empty page")', async () => {
    const upstream = (result: string) => async () => Response.json({ jsonrpc: "2.0", id: 1, result });
    const call = (method: string, result: string) => rpcFaults(upstream(result), [{ fault: "wrongChain" }])(
      new Request("http://127.0.0.1/rpc", { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params: [] }) }),
    );
    const malformed = await (await call("eth_chainId", "not-hex")).json() as { readonly result: string };
    assert.strictEqual(malformed.result, "not-hex");
    const malformedVersion = await (await call("net_version", "v1")).json() as { readonly result: string };
    assert.strictEqual(malformedVersion.result, "v1");
    const shifted = await (await call("eth_chainId", "0x1")).json() as { readonly result: string };
    assert.strictEqual(shifted.result, "0x2");
  });
});
