import { describe, expect, it } from "vitest";
import { savedDepositOf, type FeeTerms } from "../src/wallets/fee/feeCalls.ts";
const contract=`0x${"1".repeat(40)}`,token=`0x${"2".repeat(40)}`,burn=`0x${"3".repeat(40)}`;
const terms={networks:[{network:"base",chainId:8453,contract,tokens:[{address:token,kind:"SlopToken",symbol:"SLOP",decimals:18}]}],feeWallet:burn,burn} as unknown as FeeTerms;
const plan=(transaction:string)=>JSON.stringify({wallet:`0x${"4".repeat(40)}`,step:"send",transaction,way:{network:"base",chainId:8453,contract,token,symbol:"SLOP",decimals:18,amount:"100",minimumAccepted:"100",keptTo:burn}});
describe("saved deposit transaction",()=>{
  it("a saved deposit naming no transaction hash is not restored",()=>{
    expect(savedDepositOf(plan("garbage"),terms)).toBeUndefined();
    expect(savedDepositOf(plan(`0x${"a".repeat(64)}`),terms)?.transaction).toBe(`0x${"a".repeat(64)}`);
  });
});
