// spec/fees/feeReport.md, "Only an administrator reads the fee report, and it never contains a signed transaction or secret"
import { describe, expect, it } from "vitest";
import { tailNetwork } from "../src/programs/feeTail.ts";

const citation = `spec/fees/feeReport.md, "Only an administrator reads the fee report, and it never contains a signed transaction or secret"`;

describe("tailNetwork", () => {
  it(`reads a fee tail network spelled in any case (${citation})`, () => {
    expect(["base", "Base", "BASE", "bAsE", "SOLANA", "Ethereum", "robinhood2", "polygon", 42].map((value) => tailNetwork(value))).toEqual(["base", "base", "base", "base", "solana", "ethereum", undefined, undefined, undefined]);
  });
});
