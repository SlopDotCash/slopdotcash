// spec/settlement/ownerTransactions.md, "The pending request is saved before the wallet call and recovered without resubmission"
import { describe, expect, it } from "vitest";
import { evmTerms, sameBatch, savedSetting, transferCandidates, vaultKeys } from "../src/screens/funding/vault/savedPlans.ts";

const data = `0x${"0".repeat(56)}00000064`;

describe("saved plan recording spelling", () => {
  it("recovers a padded plan the same as an ordinary one", () => {
    expect(evmTerms({ vault: " 0xVault ", asset: " 0xAsset " })).toEqual(evmTerms({ vault: "0xVault", asset: "0xAsset" }));
    expect(transferCandidates({ kind: " evmCall ", value: " 0 ", data: ` ${data} ` } as never).map((candidate) => candidate.gross)).toEqual([100n, 100n, 100n, 0n]);
    expect(savedSetting({ kind: " evmSetting ", cap: " 500 ", enabled: true } as never)).toEqual({ cap: 500n, enabled: true });
    const deployment = { network: " Base-Mainnet ", vault: " 0xABC ", asset: " 0xDEF ", owner: "owner" };
    expect(vaultKeys(" proj ", deployment as never, " 2026-12 ")).toEqual(vaultKeys("proj", { ...deployment, network: "base-mainnet", vault: "0xabc", asset: "0xdef" } as never, "2026-12"));
  });

  it("matches a padded batch and still rejects a different amount", () => {
    const expected = { from: "0xabc", chainId: 1, calls: [{ to: "0xdef", data, value: "5" }] };
    const saved = { from: " 0xABC ", chainId: 1, calls: [{ to: " 0xDEF ", data: ` ${data.toUpperCase()} `, value: " 5 " }] };
    expect(sameBatch(saved as never, expected as never)).toBe(true);
    expect(sameBatch({ ...saved, calls: [{ ...saved.calls[0], value: "6" }] } as never, expected as never)).toBe(false);
  });
});
