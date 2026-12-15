// spec/contracts/solanaEscrow.md, "The owner commits an ordinary award with the 2% fee or a bounty award with the 75/25 split"; spec/contracts/solanaEscrow.md, "Anyone records a signed, fully funded allocation once per period inside its window"; spec/contracts/solanaEscrow.md, "The owner pledges free funds to one period from the current one to eleven months ahead, raising and never lowering"
import { describe, expect, it } from "vitest";
import { type Account, type Address, addressOf } from "@repo/platform/chain/solanaWire";
import { AWARD_SIZE, MONTH_PLEDGE_SIZE, MONTH_SIZE, ORIGIN_SIZE, accountDiscriminator, decodeAward, decodeMonth, decodeMonthPledge, decodeOrigin } from "../src/chain/solana/accounts.ts";
import { u32le, u64le, type U64 } from "../src/chain/solana/bytes.ts";

const citation = 'spec/contracts/solanaEscrow.md, "The owner commits an ordinary award with the 2% fee or a bounty award with the 75/25 split"';
const program = addressOf(new Uint8Array(32).fill(9)) as Address;
const filled = (value: number) => new Uint8Array(32).fill(value);
const account = (data: Uint8Array): Account => ({ owner: program, lamports: 1n, executable: false, data });

function award(named: boolean) {
  const data = new Uint8Array(AWARD_SIZE);
  data.set(accountDiscriminator("Obligation"), 0);
  data.set(u64le(100n as U64), 8);
  if (named) data.set(filled(1), 48);
  return decodeAward(account(data), program);
}

function month(named: boolean) {
  const data = new Uint8Array(MONTH_SIZE);
  data.set(accountDiscriminator("MonthlyAllocation"), 0);
  if (named) data.set(filled(1), 8);
  data.set(u32le(202612), 40);
  return decodeMonth(account(data), program);
}

function pledge(named: boolean) {
  const data = new Uint8Array(MONTH_PLEDGE_SIZE);
  data.set(accountDiscriminator("MonthPledge"), 0);
  if (named) data.set(filled(1), 8);
  data.set(u32le(202612), 40);
  data.set(u64le(9n as U64), 44);
  return decodeMonthPledge(account(data), program);
}

function origin(named: boolean) {
  const data = new Uint8Array(ORIGIN_SIZE);
  data.set(accountDiscriminator("Origin"), 0);
  if (named) data.set(filled(4), 8);
  return decodeOrigin(account(data), program);
}

describe("solana named account keys", () => {
  it(`decodes accounts naming a real project or obligation (${citation})`, () => {
    expect(award(true).kind).toBe("decoded");
    expect(month(true).kind).toBe("decoded");
    expect(pledge(true).kind).toBe("decoded");
    expect(origin(true).kind).toBe("decoded");
  });

  it(`refuses accounts naming no project or obligation (${citation})`, () => {
    expect(award(false)).toEqual({ kind: "malformed", issue: "wrongAuthority" });
    expect(month(false)).toEqual({ kind: "malformed", issue: "wrongAuthority" });
    expect(pledge(false)).toEqual({ kind: "malformed", issue: "wrongAuthority" });
    expect(origin(false)).toEqual({ kind: "malformed", issue: "wrongAuthority" });
  });
});
