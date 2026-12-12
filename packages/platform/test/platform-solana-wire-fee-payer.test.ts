// spec/settlement/solanaScan.md, "Stale or partial work leaves the authoritative prefix intact"
import { describe, expect, it } from "vitest";
import {
  SYSTEM_PROGRAM,
  TOKEN_PROGRAM,
  type Blockhash,
  type Message,
  decodeMessage,
  encodeMessage,
  encodeTransaction,
  publicKey,
} from "../src/chain/solanaWire.ts";

const citation =
  'spec/settlement/solanaScan.md, "Stale or partial work leaves the authoritative prefix intact"';

function message(requiredSignatures: number, readonlySigned: number): Message {
  return {
    version: "legacy",
    header: { requiredSignatures, readonlySigned, readonlyUnsigned: 0 },
    accountKeys: [SYSTEM_PROGRAM, TOKEN_PROGRAM],
    recentBlockhash: SYSTEM_PROGRAM as unknown as Blockhash,
    instructions: [],
    addressTableLookups: [],
  };
}

function wire(requiredSignatures: number, readonlySigned: number): Uint8Array {
  const payer = publicKey(SYSTEM_PROGRAM);
  const second = publicKey(TOKEN_PROGRAM);
  if (payer === undefined || second === undefined) throw new Error("fixture keys must decode");
  return new Uint8Array([
    requiredSignatures,
    readonlySigned,
    0,
    2,
    ...payer,
    ...second,
    ...payer,
    0,
  ]);
}

describe("solana wire fee payer", () => {
  it(`refuses to decode a message with no fee payer (${citation})`, () => {
    expect(decodeMessage(wire(0, 0))).toEqual({ kind: "malformed", reason: "invalidSignerHeader" });
  });

  it(`refuses to decode a message whose fee payer is readonly (${citation})`, () => {
    expect(decodeMessage(wire(1, 1))).toEqual({ kind: "malformed", reason: "invalidSignerHeader" });
  });

  it(`still decodes a writable fee payer with a readonly second signer (${citation})`, () => {
    const decoded = decodeMessage(wire(2, 1));
    expect(decoded.kind).toBe("decoded");
  });

  it(`refuses to encode a message with no or a readonly fee payer (${citation})`, () => {
    expect(encodeMessage(message(0, 0))).toBeUndefined();
    expect(encodeMessage(message(1, 1))).toBeUndefined();
  });

  it(`refuses to encode a transaction with a readonly fee payer and encodes a writable one (${citation})`, () => {
    const signature = new Uint8Array(64);
    expect(encodeTransaction({ signatures: [signature], message: message(1, 1) })).toBeUndefined();
    expect(encodeTransaction({ signatures: [signature], message: message(1, 0) })).toBeDefined();
  });
});
