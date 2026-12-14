import { assert, describe, it } from "@effect/vitest";
import { ownerChangeOf } from "../src/program/manifest.ts";

const asset = (verifiedAt: string, address = "0x2") => ({
  amount: {
    currency: "USDC",
    decimals: 6,
    network: "base",
    asset: { address, chainId: "8453", cluster: null, decimals: 6, kind: "erc20", network: "base", symbol: "USDC", verifiedAt },
  },
});
const approvers = (technical: ReadonlyArray<{ githubId: string; login: string }>) => ({ approvers: { technical }, sponsor: { githubId: "1" } });
const change = (previous: unknown, next: unknown) =>
  ownerChangeOf({ previous, next, effectiveStatus: "open", actorGithubId: "1", canManageContacts: false, splitApprover: false, fundsAvailable: true });

describe("ownerChangeOf semantic no-ops", () => {
  it('treats asset re-verification and approver reordering as unchanged, real changes still count (spec/security/program.md, "A program revision needs current owner authority and exact split rules")', () => {
    assert.deepStrictEqual(
      {
        reverified: change(asset("2026-12-01T00:00:00.000Z"), asset("2026-12-14T00:00:00.000Z")).assetChanged,
        addressChanged: change(asset("2026-12-01T00:00:00.000Z"), asset("2026-12-01T00:00:00.000Z", "0x3")).assetChanged,
        reordered: change(
          approvers([{ githubId: "1", login: "a" }, { githubId: "2", login: "b" }]),
          approvers([{ githubId: "2", login: "b" }, { githubId: "1", login: "a" }]),
        ).contactsChanged,
        replaced: change(
          approvers([{ githubId: "1", login: "a" }]),
          approvers([{ githubId: "2", login: "b" }]),
        ).contactsChanged,
      },
      { reverified: false, addressChanged: true, reordered: false, replaced: true },
    );
  });
});
