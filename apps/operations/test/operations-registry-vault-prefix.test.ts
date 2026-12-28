// spec/settlement/prizeSigner.md, "A prize vault is never a project's monthly vault"
import { describe, expect, it } from "vitest";
import { evaluateVault } from "../src/watch/registry.vibe";

const now = Date.parse("2026-12-28T12:00:00.000Z");
const response = (vault: string) => ({
  projectId: "slop",
  staleAfterMs: 3_600_000,
  snapshots: [{ network: "base-mainnet", vault, observedAt: "2026-12-28T11:59:00.000Z" }],
});

describe("evaluateVault", () => {
  it("a vault registered with an uppercase 0X prefix finds its cached snapshot under the 0x spelling", () => {
    const expected = { projectId: "slop", network: "base-mainnet", vault: "0X4F8900000000000000000000000000000000ABCD" };
    expect(evaluateVault(expected, response("0x4f8900000000000000000000000000000000abcd"), now).ok).toBe(true);
    expect(evaluateVault({ ...expected, vault: "0x4f8900000000000000000000000000000000abcd" }, response("0X4F8900000000000000000000000000000000ABCD"), now).ok).toBe(true);
  });

  it("a Solana vault differing only by case has no cached snapshot", () => {
    const expected = { projectId: "slop", network: "solana-mainnet", vault: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v" };
    const listed = { projectId: "slop", staleAfterMs: 3_600_000, snapshots: [{ network: "solana-mainnet", vault: "epjfWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", observedAt: "2026-12-28T11:59:00.000Z" }] };
    expect(evaluateVault(expected, listed, now)).toMatchObject({ ok: false, detail: "no cached snapshot for this vault" });
  });
});
