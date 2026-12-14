// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { describe, expect, it } from "vitest";
import { groupKey } from "../src/release/record/receipts.ts";

describe("receipt group key", () => {
  it("groups an EVM asset spelled checksummed and lowercase under one key", () => {
    expect(groupKey("alpha", "2026-12", "base-mainnet", "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913"))
      .toBe(groupKey("alpha", "2026-12", "base-mainnet", "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913"));
  });

  it("keeps a Solana asset address case-exact and other fields distinct", () => {
    expect(groupKey("alpha", "2026-12", "solana-mainnet", "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"))
      .not.toBe(groupKey("alpha", "2026-12", "solana-mainnet", "epjfwdD5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"));
    expect(groupKey("alpha", "2026-12", "base-mainnet", "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913"))
      .not.toBe(groupKey("alpha", "2026-11", "base-mainnet", "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913"));
  });
});
