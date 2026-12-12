// spec/frontend/feePages.md, "Story: Pay a refundable deposit for a pull request or a private report from any wallet"
import { describe, expect, it } from "vitest";
import { encodeBase58Bytes, solanaWireBytes } from "../src/wallets/fee/solanaFeeHelpers.ts";

const payerKey = new Uint8Array(32).fill(7);
const payer = encodeBase58Bytes(payerKey);
const message = Uint8Array.from([
  1, 0, 2, 3,
  ...payerKey,
  ...new Uint8Array(32).fill(9),
  ...new Uint8Array(32).fill(3),
  ...new Uint8Array(32).fill(5),
  1, 1, 1, 0, 1, 42,
]);
const citation = "spec/frontend/feePages.md, \"Story: Pay a refundable deposit for a pull request or a private report from any wallet\"";

describe("a prepared Solana fee message reaches the wallet as an unsigned transaction", () => {
  it(`wraps the message behind one empty signature slot (${citation})`, () => {
    const wire = solanaWireBytes(message, payer);
    expect(wire?.length).toBe(message.length + 65);
    expect(wire?.[0]).toBe(1);
    expect(wire?.subarray(1, 65).every((byte) => byte === 0)).toBe(true);
    expect(wire?.subarray(65)).toEqual(message);
  });

  it(`keeps an already unsigned transaction as it is (${citation})`, () => {
    const wire = solanaWireBytes(message, payer);
    expect(wire).toBeDefined();
    expect(solanaWireBytes(wire ?? new Uint8Array(0), payer)).toEqual(wire);
  });

  it(`refuses a message whose fee payer is another wallet (${citation})`, () => {
    expect(solanaWireBytes(message, encodeBase58Bytes(new Uint8Array(32).fill(8)))).toBeUndefined();
  });

  it(`refuses an empty or truncated prepared message (${citation})`, () => {
    expect(solanaWireBytes(new Uint8Array(0), payer)).toBeUndefined();
    expect(solanaWireBytes(message.subarray(0, 68), payer)).toBeUndefined();
  });

  it(`refuses a message with a readonly fee payer (${citation})`, () => {
    const readonly = Uint8Array.from(message);
    readonly[1] = 1;
    expect(solanaWireBytes(readonly, payer)).toBeUndefined();
  });
});
