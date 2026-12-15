// spec/contracts/solanaEscrow.md, "The owner pledges free funds to one period from the current one to eleven months ahead, raising and never lowering"; spec/contracts/solanaEscrow.md, "Open pledges never exceed the free balance, and a closed pledge's period was committed or its window closed"
import { describe, expect, it } from "vitest";
import { type Account, type Address, addressOf } from "@repo/platform/chain/solanaWire";
import { MONTH_PLEDGE_SIZE, accountDiscriminator, decodeMonthPledge, decodeMonthPledgePresence } from "../src/chain/solana/accounts.ts";
import { u32le, u64le, type U64 } from "../src/chain/solana/bytes.ts";

const citation = 'spec/contracts/solanaEscrow.md, "The owner pledges free funds to one period from the current one to eleven months ahead, raising and never lowering"';
const program = addressOf(new Uint8Array(32).fill(9)) as Address;
const account = (data: Uint8Array): Account => ({ owner: program, lamports: 1n, executable: false, data });

function pledge(fields: { readonly period?: number; readonly amount?: bigint; readonly open?: boolean }) {
  const data = new Uint8Array(MONTH_PLEDGE_SIZE);
  data.set(accountDiscriminator("MonthPledge"), 0);
  data.set(new Uint8Array(32).fill(1), 8);
  data.set(u32le(fields.period ?? 202612), 40);
  data.set(u64le((fields.amount ?? 9n) as U64), 44);
  data[52] = fields.open === false ? 0 : 1;
  data[53] = 254;
  return account(data);
}

describe("solana month pledge state", () => {
  it(`decodes the pledges the escrow can hold (${citation})`, () => {
    expect(decodeMonthPledge(pledge({}), program).kind).toBe("decoded");
    expect(decodeMonthPledge(pledge({ open: false }), program).kind).toBe("decoded");
    expect(decodeMonthPledge(pledge({ amount: 1n }), program).kind).toBe("decoded");
    expect(decodeMonthPledgePresence(undefined, program)).toEqual({ kind: "decoded", value: false });
    expect(decodeMonthPledgePresence(pledge({}), program)).toEqual({ kind: "decoded", value: true });
    expect(decodeMonthPledgePresence(pledge({ open: false }), program)).toEqual({ kind: "decoded", value: true });
  });

  it(`refuses a pledge of zero, open or closed (${citation})`, () => {
    expect(decodeMonthPledge(pledge({ amount: 0n }), program)).toEqual({ kind: "malformed", issue: "invalidState" });
    expect(decodeMonthPledge(pledge({ amount: 0n, open: false }), program)).toEqual({ kind: "malformed", issue: "invalidState" });
    expect(decodeMonthPledgePresence(pledge({ amount: 0n }), program)).toEqual({ kind: "malformed", issue: "invalidState" });
  });

  it(`presence refuses a pledge naming no calendar period (${citation})`, () => {
    expect(decodeMonthPledgePresence(pledge({ period: 202613 }), program)).toEqual({ kind: "malformed", issue: "invalidPeriod" });
    expect(decodeMonthPledgePresence(pledge({ period: 202600 }), program)).toEqual({ kind: "malformed", issue: "invalidPeriod" });
    expect(decodeMonthPledgePresence(pledge({ period: 199912 }), program)).toEqual({ kind: "malformed", issue: "invalidPeriod" });
  });
});
