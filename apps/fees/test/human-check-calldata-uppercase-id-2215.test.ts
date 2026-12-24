// spec/fees/humanCheckResolutions.md, "The resolver signs resolve only for a recorded decision on a deposit the contract still holds as disputed"
import { describe, expect, it } from "vitest";
import { depositsCalldata, resolveCalldata } from "../src/humanChecks/abi.ts";

describe("a human-check deposit id recorded in uppercase hex", () => {
  const lower = `0x${"ab".repeat(32)}`;
  const upper = `0X${"AB".repeat(32)}`;

  it("still builds the same deposits and resolve calldata as its lowercase form", () => {
    expect(depositsCalldata(upper)).toBe(depositsCalldata(lower));
    expect(depositsCalldata(upper)).toBeDefined();
    expect(resolveCalldata({ chainId: 8453, contract: "0x0000000000000000000000000000000000000001", depositId: upper, refund: true })).toBe(resolveCalldata({ chainId: 8453, contract: "0x0000000000000000000000000000000000000001", depositId: lower, refund: true }));
    expect(resolveCalldata({ chainId: 8453, contract: "0x0000000000000000000000000000000000000001", depositId: upper, refund: false })).toBeDefined();
  });

  it("still refuses a malformed or short id", () => {
    expect(depositsCalldata(`0x${"zz".repeat(32)}`)).toBeUndefined();
    expect(depositsCalldata("0xabcd")).toBeUndefined();
    expect(resolveCalldata({ chainId: 8453, contract: "0x0000000000000000000000000000000000000001", depositId: "not-a-word", refund: true })).toBeUndefined();
  });
});
