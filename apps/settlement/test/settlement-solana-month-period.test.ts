// spec/contracts/solanaEscrow.md, "Anyone records a signed, fully funded allocation once per period inside its window"
import type { Account, Address } from "@repo/platform/chain/solanaWire";
import { describe, expect, it } from "vitest";
import { MONTH_PLEDGE_SIZE, MONTH_SIZE, accountDiscriminator, decodeMonth, decodeMonthPledge } from "../src/chain/solana/accounts.ts";

const program = "11111111111111111111111111111111" as Address;
const account = (name: string, size: number, period: number): Account => {
  const data = new Uint8Array(size);
  data.set(accountDiscriminator(name));
  new DataView(data.buffer).setUint32(40, period, true);
  return { owner: program, lamports: 1n, data, executable: false };
};

describe("Solana month account periods", () => {
  it("refuses a MonthlyAllocation naming a month that does not exist", () => {
    expect(decodeMonth(account("MonthlyAllocation", MONTH_SIZE, 202613), program)).toEqual({ kind: "malformed", issue: "invalidPeriod" });
  });

  it("refuses a MonthPledge naming a month that does not exist", () => {
    expect(decodeMonthPledge(account("MonthPledge", MONTH_PLEDGE_SIZE, 202600), program)).toEqual({ kind: "malformed", issue: "invalidPeriod" });
  });

  it("still decodes accounts naming a real month", () => {
    expect(decodeMonth(account("MonthlyAllocation", MONTH_SIZE, 202612), program)).toMatchObject({ kind: "decoded", value: { period: 202612 } });
    expect(decodeMonthPledge(account("MonthPledge", MONTH_PLEDGE_SIZE, 202612), program)).toMatchObject({ kind: "decoded", value: { period: 202612 } });
  });
});
