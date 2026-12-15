// spec/contracts/solanaEscrow.md, "The owner commits an ordinary award with the 2% fee or a bounty award with the 75/25 split"
import { describe, expect, it } from "vitest";
import { type Account, type Address, addressOf } from "@repo/platform/chain/solanaWire";
import { AWARD_SIZE, accountDiscriminator, decodeAward } from "../src/chain/solana/accounts.ts";
import { digestBytes, digestOf, i64le, u64le, type Digest, type I64, type U64 } from "../src/chain/solana/bytes.ts";
import { awardId } from "../src/chain/solana/pda.ts";

const citation = 'spec/contracts/solanaEscrow.md, "The owner commits an ordinary award with the 2% fee or a bounty award with the 75/25 split"';
const program = addressOf(new Uint8Array(32).fill(9)) as Address;
const filled = (value: number) => new Uint8Array(32).fill(value);
const account = (data: Uint8Array): Account => ({ owner: program, lamports: 1n, executable: false, data });

function award(fields: { readonly project?: number; readonly source?: number; readonly idProject?: number; readonly idSource?: number }) {
  const data = new Uint8Array(AWARD_SIZE);
  data.set(accountDiscriminator("Obligation"), 0);
  data.set(u64le(100n as U64), 8);
  data.set(filled(fields.source ?? 7), 16);
  const project = addressOf(filled(fields.project ?? 3)) as Address;
  data.set(filled(fields.project ?? 3), 48);
  const idProject = addressOf(filled(fields.idProject ?? fields.project ?? 3)) as Address;
  const idSource = digestOf(filled(fields.idSource ?? fields.source ?? 7)) as Digest;
  data.set(digestBytes(awardId(idProject, idSource)), 80);
  data.set(u64le(42n as U64), 112);
  data.set(u64le(98n as U64), 120);
  data.set(u64le(2n as U64), 128);
  data.set(i64le(1700000000n as I64), 137);
  void project;
  return decodeAward(account(data), program);
}

describe("solana award id binding", () => {
  it(`decodes obligations whose stored id is the only valid id for their project and source (${citation})`, () => {
    expect(award({}).kind).toBe("decoded");
    expect(award({ project: 4, source: 8 }).kind).toBe("decoded");
    expect(award({ source: 0 }).kind).toBe("decoded");
  });

  it(`refuses obligations whose stored id names another source or project (${citation})`, () => {
    expect(award({ idSource: 8 })).toEqual({ kind: "malformed", issue: "invalidAward" });
    expect(award({ idProject: 4 })).toEqual({ kind: "malformed", issue: "invalidAward" });
    expect(award({ source: 9 })).toEqual({ kind: "malformed", issue: "invalidAward" });
  });
});
