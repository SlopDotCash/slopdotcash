// spec/fees/feeReport.md, "Only an administrator reads the fee report, and it never contains a signed transaction or secret"
import { describe, expect, it } from "vitest";
import { tailNetwork } from "../src/programs/feeTail.ts";

describe("tail network case", () => {
  it("a network name in capitals still names its network", () => {
    expect(tailNetwork("BASE")).toBe("base");
    expect(tailNetwork("SOLANA")).toBe("solana");
    expect(tailNetwork("Ethereum")).toBe("ethereum");
  });
  it("an unknown or malformed name names nothing", () => {
    expect(tailNetwork("polygon")).toBeUndefined();
    expect(tailNetwork("base1")).toBeUndefined();
    expect(tailNetwork(" base")).toBeUndefined();
  });
});
