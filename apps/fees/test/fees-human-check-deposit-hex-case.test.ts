// spec/fees/humanCheckResolutions.md, "The resolver signs resolve only for a recorded decision on a deposit the contract still holds as disputed"
import { describe, expect, it } from "vitest";
import { depositsCalldata, resolveCalldata } from "../src/humanChecks/abi.ts";

describe("human check deposit id hex case", () => {
  it("reads and resolves a deposit named in uppercase hex", () => {
    const depositId = `0x${"AB".repeat(32)}`;
    expect(depositsCalldata(depositId)).toBe(depositsCalldata(depositId.toLowerCase()));
    expect(resolveCalldata({ depositId, refund: true } as never)).toBe(resolveCalldata({ depositId: depositId.toLowerCase(), refund: true } as never));
  });

  it("still refuses a short deposit id", () => {
    expect(depositsCalldata("0x1234")).toBeUndefined();
    expect(resolveCalldata({ depositId: "0x1234", refund: true } as never)).toBeUndefined();
  });
});
