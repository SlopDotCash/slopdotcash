// spec/fees/humanCheckResolutions.md, "The resolver signs resolve only for a recorded decision on a deposit the contract still holds as disputed"
import { describe, expect, it } from "vitest";
import { depositsCalldata } from "../src/humanChecks/abi.ts";

describe("deposit id case", () => {
  it("an uppercase deposit id names the same deposit", () => {
    const lower = `0x${"ab".repeat(32)}`;
    expect(depositsCalldata(lower.toUpperCase().replace("0X", "0x"))).toBe(depositsCalldata(lower));
    expect(depositsCalldata(`0x${"AB".repeat(32)}`)).toBeDefined();
  });
  it("a malformed id still names nothing", () => {
    expect(depositsCalldata("0xab")).toBeUndefined();
    expect(depositsCalldata(`0x${"zz".repeat(32)}`)).toBeUndefined();
  });
});
