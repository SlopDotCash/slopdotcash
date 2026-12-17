import { encodeEventTopics, parseAbi } from "viem";
import { describe, expect, it } from "vitest";
import { feesClaimedLogs } from "../src/claims/escrowAbi.ts";
const vault = `0x${"1".repeat(40)}`;
const topics = encodeEventTopics({ abi: parseAbi(["event FeesClaimed(address indexed feeRecipient, uint128 amount)"]), eventName: "FeesClaimed", args: { feeRecipient: `0x${"2".repeat(40)}` } });
const log = (address: string) => ({ address, topics, data: `0x${"0".repeat(63)}5` as const });
describe("malformed claim vault",()=>{
  it("claimed fees from a malformed vault address are not read",()=>{
    expect(feesClaimedLogs([log("vault")], "vault")).toEqual([]);
    expect(feesClaimedLogs([log(vault)], vault)).toEqual([{ recipient: `0x${"2".repeat(40)}`, amount: 5n }]);
  });
});
