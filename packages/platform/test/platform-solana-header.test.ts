// spec/settlement/solanaScan.md, "A fresh scan invocation verifies the selected endpoint's network"
import { assert, describe, it } from "@effect/vitest";
import { SYSTEM_PROGRAM, TOKEN_PROGRAM, decodeMessage, encodeMessage, type Blockhash, type Message } from "../src/chain/solanaWire.ts";

const message = (requiredSignatures: number, readonlySigned: number): Message => ({
  version: "legacy",
  header: { requiredSignatures, readonlySigned, readonlyUnsigned: 1 },
  accountKeys: [SYSTEM_PROGRAM, TOKEN_PROGRAM],
  recentBlockhash: SYSTEM_PROGRAM as unknown as Blockhash,
  instructions: [],
});

const wire = (requiredSignatures: number, readonlySigned: number, readonlyUnsigned = 1): Uint8Array =>
  Uint8Array.from([requiredSignatures, readonlySigned, readonlyUnsigned, 2, ...new Uint8Array(64), ...new Uint8Array(32), 0]);

describe("Solana message header (spec/settlement/solanaScan.md, \"A fresh scan invocation verifies the selected endpoint's network\")", () => {
  it("refuses a header with no writable fee payer", () => {
    assert.deepStrictEqual(decodeMessage(wire(0, 0)), { kind: "malformed", issue: "invalidSignerHeader" });
    assert.deepStrictEqual(decodeMessage(wire(1, 1)), { kind: "malformed", issue: "invalidSignerHeader" });
    assert.strictEqual(encodeMessage(message(0, 0)), undefined);
    assert.strictEqual(encodeMessage(message(1, 1)), undefined);
  });

  it("keeps a header whose fee payer is writable", () => {
    assert.strictEqual(decodeMessage(wire(1, 0)).kind, "decoded");
    assert.strictEqual(decodeMessage(wire(2, 1, 0)).kind, "decoded");
    assert.notStrictEqual(encodeMessage(message(1, 0)), undefined);
  });
});
