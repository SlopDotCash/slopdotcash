// spec/backend/sponsorProgrammes.md, "A programme binds its sponsor, project, months, fee rate, rules digest, and signed terms"
import { describe, expect, it } from "vitest";
import { canonicalTxHash } from "../src/sponsors/routes.vibe";

describe("canonicalTxHash", () => {
  it("spells one EVM transaction one way with or without the 0x prefix", () => {
    const hex = "ab".repeat(32);
    expect(canonicalTxHash("base", hex)).toBe(`0x${hex}`);
    expect(canonicalTxHash("base", `0x${hex}`)).toBe(`0x${hex}`);
    expect(canonicalTxHash("ethereum", `0X${hex.toUpperCase()}`)).toBe(`0x${hex}`);
    expect(canonicalTxHash("solana", hex)).toBe(hex);
    expect(canonicalTxHash("base", "0x1234567890abcdef1234")).toBe("0x1234567890abcdef1234");
  });
});
