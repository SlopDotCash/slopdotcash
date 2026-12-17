import { describe, expect, it } from "vitest";
import { bindCalldata } from "../src/chain/evm/typedData.ts";
const input = (v: string) => ({ actor: 1n, destination: `0x${"1".repeat(40)}`, expectedVersion: 1n, claimDigest: `0x${"2".repeat(64)}`, expiresAt: 9999999999n, walletSignature: `0x${"3".repeat(128)}${v}` }) as never;
describe("bind signature recovery",()=>{
  it("a bind signature with no recovery byte builds no calldata",()=>{
    expect(()=>bindCalldata(input("00"))).toThrow(RangeError);
    expect(bindCalldata(input("1b"))).toMatch(/^0x[0-9a-f]+$/u);
  });
});
