// spec/contracts/solanaEscrow.md, "The vault holds exactly the free, reserved and accrued funds plus uncredited transfers, above its rent reserve"; spec/contracts/solanaEscrow.md, "Reserves are exactly the unpaid awards plus outstanding monthly gross, and paid totals are exactly the paid awards"; spec/contracts/solanaEscrow.md, "Open pledges never exceed the free balance, and a closed pledge's period was committed or its window closed"
import { describe, expect, it } from "vitest";
import { type Account, type Address, addressOf } from "@repo/platform/chain/solanaWire";
import { PRE_PLEDGE_PROJECT_SIZE, PROJECT_SIZE, accountDiscriminator, decodeProject } from "../src/chain/solana/accounts.ts";
import { u64le, type U64 } from "../src/chain/solana/bytes.ts";

const citation = 'spec/contracts/solanaEscrow.md, "Reserves are exactly the unpaid awards plus outstanding monthly gross, and paid totals are exactly the paid awards"';
const program = addressOf(new Uint8Array(32).fill(9)) as Address;
const account = (data: Uint8Array): Account => ({ owner: program, lamports: 1n, executable: false, data });

function project(fields: { readonly reserved?: bigint; readonly deposited?: bigint; readonly paid?: bigint; readonly payoutFees?: bigint; readonly withdrawnGross?: bigint; readonly monthlyOutstanding?: bigint; readonly pledgedOpen?: bigint }, size: number = PROJECT_SIZE) {
  const data = new Uint8Array(size);
  data.set(accountDiscriminator("Project"), 0);
  data.set(u64le((fields.reserved ?? 0n) as U64), 200);
  data.set(u64le((fields.deposited ?? 0n) as U64), 208);
  data.set(u64le((fields.paid ?? 0n) as U64), 216);
  data.set(u64le((fields.payoutFees ?? 0n) as U64), 224);
  data.set(u64le((fields.withdrawnGross ?? 0n) as U64), 232);
  data.set(u64le((fields.monthlyOutstanding ?? 0n) as U64), 324);
  if (size === PROJECT_SIZE) data.set(u64le((fields.pledgedOpen ?? 0n) as U64), 332);
  return decodeProject(account(data), program);
}

describe("solana project counter conservation", () => {
  it(`decodes the project counters the escrow can hold (${citation})`, () => {
    expect(project({}).kind).toBe("decoded");
    expect(project({ deposited: 100n, reserved: 40n, monthlyOutstanding: 40n, pledgedOpen: 60n }).kind).toBe("decoded");
    expect(project({ deposited: 100n, paid: 30n, payoutFees: 2n, withdrawnGross: 10n, reserved: 20n, monthlyOutstanding: 5n, pledgedOpen: 38n }).kind).toBe("decoded");
    expect(project({ deposited: 50n, reserved: 50n, monthlyOutstanding: 50n }).kind).toBe("decoded");
    expect(project({ deposited: 50n, reserved: 50n, monthlyOutstanding: 50n }, PRE_PLEDGE_PROJECT_SIZE).kind).toBe("decoded");
    expect(project({ deposited: 100n, paid: 98n, payoutFees: 2n }).kind).toBe("decoded");
  });

  it(`refuses project counters the escrow cannot hold (${citation})`, () => {
    expect(project({ deposited: 100n, reserved: 40n, monthlyOutstanding: 41n })).toEqual({ kind: "malformed", issue: "invalidState" });
    expect(project({ deposited: 100n, reserved: 40n, monthlyOutstanding: 40n, pledgedOpen: 61n })).toEqual({ kind: "malformed", issue: "invalidState" });
    expect(project({ deposited: 10n, reserved: 11n })).toEqual({ kind: "malformed", issue: "invalidState" });
    expect(project({ deposited: 100n, paid: 90n, payoutFees: 5n, withdrawnGross: 10n })).toEqual({ kind: "malformed", issue: "invalidState" });
    expect(project({ deposited: 50n, reserved: 40n, monthlyOutstanding: 41n }, PRE_PLEDGE_PROJECT_SIZE)).toEqual({ kind: "malformed", issue: "invalidState" });
    expect(project({ pledgedOpen: 77n })).toEqual({ kind: "malformed", issue: "invalidState" });
  });
});
