// spec/contracts/solanaEscrow.md, "The identity authority and the destination both sign a binding for the project's network"; spec/contracts/solanaEscrow.md, "The owner vetoes the latest unpaid binding version once, inside a review window and within the cap"; spec/contracts/solanaEscrow.md, "Block time is positive"
import { describe, expect, it } from "vitest";
import { type Account, type Address, addressOf } from "@repo/platform/chain/solanaWire";
import { BINDING_SIZE, accountDiscriminator, decodeBinding } from "../src/chain/solana/accounts.ts";
import { i64le, u64le, type I64, type U64 } from "../src/chain/solana/bytes.ts";

const citation = 'spec/contracts/solanaEscrow.md, "The identity authority and the destination both sign a binding for the project\'s network"';
const program = addressOf(new Uint8Array(32).fill(9)) as Address;
const filled = (value: number) => new Uint8Array(32).fill(value);
const account = (data: Uint8Array): Account => ({ owner: program, lamports: 1n, executable: false, data });

function binding(fields: { readonly claim?: number; readonly authority?: number; readonly actor?: bigint; readonly destination?: number; readonly version?: bigint; readonly boundAt?: bigint; readonly paidVersion?: bigint; readonly vetoCount?: number }) {
  const data = new Uint8Array(BINDING_SIZE);
  data.set(accountDiscriminator("WalletBinding"), 0);
  if (fields.claim !== 0) data.set(filled(fields.claim ?? 5), 8);
  if (fields.authority !== 0) data.set(filled(fields.authority ?? 2), 40);
  data.set(u64le((fields.actor ?? 7n) as U64), 72);
  if (fields.destination !== 0) data.set(filled(fields.destination ?? 3), 112);
  data.set(u64le((fields.version ?? 1n) as U64), 144);
  data.set(i64le((fields.boundAt ?? 1700000000n) as I64), 152);
  data.set(u64le((fields.paidVersion ?? 0n) as U64), 160);
  data[168] = fields.vetoCount ?? 0;
  return decodeBinding(account(data), program);
}

describe("solana wallet binding shape", () => {
  it(`decodes the bindings the escrow can hold (${citation})`, () => {
    expect(binding({}).kind).toBe("decoded");
    expect(binding({ version: 3n, paidVersion: 3n, vetoCount: 3 }).kind).toBe("decoded");
    expect(binding({ version: 2n, paidVersion: 1n, vetoCount: 2 }).kind).toBe("decoded");
    expect(binding({ boundAt: 1n }).kind).toBe("decoded");
  });

  it(`refuses bindings with a zero or shared authority (${citation})`, () => {
    expect(binding({ authority: 0 })).toEqual({ kind: "malformed", issue: "wrongAuthority" });
    expect(binding({ destination: 0 })).toEqual({ kind: "malformed", issue: "wrongAuthority" });
    expect(binding({ destination: 2 })).toEqual({ kind: "malformed", issue: "wrongAuthority" });
  });

  it(`refuses binding states outside the program bounds (${citation})`, () => {
    expect(binding({ actor: 0n })).toEqual({ kind: "malformed", issue: "invalidState" });
    expect(binding({ version: 0n })).toEqual({ kind: "malformed", issue: "invalidState" });
    expect(binding({ version: 1n, paidVersion: 2n })).toEqual({ kind: "malformed", issue: "invalidState" });
    expect(binding({ boundAt: 0n })).toEqual({ kind: "malformed", issue: "invalidState" });
    expect(binding({ boundAt: -5n })).toEqual({ kind: "malformed", issue: "invalidState" });
    expect(binding({ claim: 0 })).toEqual({ kind: "malformed", issue: "invalidState" });
    expect(binding({ vetoCount: 4 })).toEqual({ kind: "malformed", issue: "invalidState" });
  });
});
