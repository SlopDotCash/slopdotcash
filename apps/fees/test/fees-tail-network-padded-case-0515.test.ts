// spec/fees/feeReport.md, "Only an administrator reads the fee report, and it never contains a signed transaction or secret"
import { describe, expect, it } from "vitest";
import { tailNetwork } from "../src/programs/feeTail.ts";

describe("fee tail network recording spelling", () => {
  it("reads a padded or differently-cased network the same as an ordinary one", () => {
    expect(tailNetwork(" base ")).toBe("base");
    expect(tailNetwork("BASE")).toBe("base");
    expect(tailNetwork(" Solana ")).toBe("solana");
    expect(tailNetwork("base")).toBe("base");
  });

  it("still reads an unrecognized network as none", () => {
    expect(tailNetwork("polygon")).toBeUndefined();
    expect(tailNetwork("")).toBeUndefined();
    expect(tailNetwork(undefined)).toBeUndefined();
  });
});
