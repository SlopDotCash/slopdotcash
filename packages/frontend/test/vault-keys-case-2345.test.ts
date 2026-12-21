// spec/settlement/ownerTransactions.md, "The pending request is saved before the wallet call and recovered without resubmission"
import { describe, expect, it } from "vitest";
import { vaultKeys } from "../src/screens/funding/vault/savedPlans.ts";

describe("vault storage keys", () => {
  it("names the same keys for another spelling of the same deployment", () => {
    const recorded = { network: " Base ", vault: " 0xAbCdEf0000000000000000000000000000000001 ", asset: "0X833589FCD6EDB6E08F4C7C32D4F71B54BDA02913" } as never;
    const canonical = { network: "base", vault: "0xabcdef0000000000000000000000000000000001", asset: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913" } as never;
    expect(vaultKeys(" engine ", recorded, " 2026-12 ")).toEqual(vaultKeys("engine", canonical, "2026-12"));
  });

  it("still keeps the case of a non-EVM address", () => {
    const upper = { network: "solana", vault: "VaultAbC", asset: "MintXyZ" } as never;
    const lower = { network: "solana", vault: "vaultabc", asset: "mintxyz" } as never;
    expect(vaultKeys("engine", upper, "2026-12").transfer).not.toBe(vaultKeys("engine", lower, "2026-12").transfer);
  });
});
