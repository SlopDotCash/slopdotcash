// spec/operations/intakeHealth.md, "The hourly watch only reads and alerts after three hours"
import { describe, expect, it } from "vitest";
import { evaluateVault } from "../src/watch/registry.vibe";

const now = Date.parse("2026-12-14T00:00:00.000Z");
const response = (vault: string) => ({
  projectId: "slopdotcash",
  staleAfterMs: 3_600_000,
  snapshots: [{ network: "base-mainnet", vault, observedAt: "2026-12-14T00:00:00.000Z" }],
});

describe("evaluateVault", () => {
  it("finds the snapshot of a vault registered with a 0X prefix", () => {
    const vault = `0x${"ab".repeat(20)}`;
    expect(evaluateVault({ projectId: "slopdotcash", network: "base-mainnet", vault: `0X${"AB".repeat(20)}` }, response(vault), now).ok).toBe(true);
    expect(evaluateVault({ projectId: "slopdotcash", network: "base-mainnet", vault }, response(`0X${"AB".repeat(20)}`), now).ok).toBe(true);
    expect(evaluateVault({ projectId: "slopdotcash", network: "base-mainnet", vault }, response(`0x${"cd".repeat(20)}`), now).ok).toBe(false);
  });
});
