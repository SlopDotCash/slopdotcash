// spec/settlement/prizeSigner.md, "Story: Sign a ready prize award list once"
import { describe, expect, it } from "vitest";
import { targetOf } from "../src/prizes/publication.vibe";

const evmVault = `0x${"a".repeat(40)}`;
const solanaVault = "11111111111111111111111111111111";

describe("targetOf", () => {
  it("reads the latest EVM list and a chosen Solana list", () => {
    expect(targetOf({ network: "base-mainnet", vault: evmVault }, new URLSearchParams())).toEqual({
      kind: "evm",
      vault: evmVault,
      network: "base-mainnet",
    });
    expect(targetOf({ network: "solana-mainnet", vault: solanaVault }, new URLSearchParams("sequence=2"))).toEqual({
      kind: "solana",
      vault: solanaVault,
      sequence: 2,
    });
  });

  it("refuses a sequence it cannot honour", () => {
    expect(targetOf({ network: "base-mainnet", vault: evmVault }, new URLSearchParams("sequence=2"))).toBeUndefined();
    expect(targetOf({ network: "solana-mainnet", vault: solanaVault }, new URLSearchParams("sequence=2&sequence=3"))).toBeUndefined();
  });
});
