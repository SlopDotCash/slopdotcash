// spec/settlement/prizeSigner.md, "A prize vault is never a project's monthly vault"; spec/backend/projects.md, "Owner revisions publish at once against the expected revision"
import { describe, expect, it } from "vitest";
import { isAssetFixed, reviewOf } from "../src/screens/setup/update/revision.ts";

const citation = `spec/settlement/prizeSigner.md, "A prize vault is never a project's monthly vault"; spec/backend/projects.md, "Owner revisions publish at once against the expected revision"`;

function manifestWith(deployments: ReadonlyArray<unknown>) {
  return {
    reward: { kind: "monthly-pool", fundingState: "pledged", paymentMode: "disabled", committedMinor: "0" },
    escrow: { deployments },
  } as Parameters<typeof isAssetFixed>[0];
}

describe("Owner revision asset lock", () => {
  it(`leaves the reward asset editable when only a prize vault is deployed (${citation})`, () => {
    expect(isAssetFixed(manifestWith([{ network: "base-mainnet", vault: "0xaa", kind: "prize", prizeId: "0x11" }]))).toBe(false);
    expect(isAssetFixed(manifestWith([]))).toBe(false);
  });

  it(`keeps the reward asset locked when an ordinary escrow deployment exists (${citation})`, () => {
    expect(isAssetFixed(manifestWith([{ network: "base-mainnet", vault: "0x01" }]))).toBe(true);
    expect(
      isAssetFixed(
        manifestWith([
          { network: "base-mainnet", vault: "0xaa", kind: "prize", prizeId: "0x11" },
          { network: "base-mainnet", vault: "0x01" },
        ]),
      ),
    ).toBe(true);
  });

  it(`keeps a prize deployment when the owner moves the monthly pool to another network (${citation})`, () => {
    const prize = { network: "ethereum-mainnet", vault: "0x00000000000000000000000000000000000000aa", kind: "prize", prizeId: `0x${"11".repeat(32)}` };
    const raw = {
      headline: "A project headline",
      description: "A project goal that is long enough.",
      links: {},
      contribution: { approvedScope: "Fix bugs." },
      repositories: [],
      reward: {
        kind: "monthly-pool",
        currency: "USDC",
        chain: "ethereum",
        rewardStartAt: "2026-11-01T00:00:00.000Z",
        monthlyCapMinor: "1000000000",
        committedMinor: "0",
        fundingState: "pledged",
        paymentMode: "disabled",
      },
      rewardAsset: { network: "ethereum", kind: "stablecoin", symbol: "USDC", decimals: 6 },
      escrow: {
        schemaVersion: "1",
        effectiveCycle: "2026-11",
        chain: "ethereum",
        feeBasisPoints: 200,
        withdrawalFeeBasisPoints: 200,
        feeMode: "deduct-from-gross",
        deployments: [prize],
      },
    };
    const managed = { revision: 1, raw, manifest: raw } as Parameters<typeof reviewOf>[0];
    const review = reviewOf(managed, { fields: { fundingMode: "monthly", network: "base" }, baseRevision: 1 }, new Date("2026-12-15T00:00:00.000Z"));
    expect(review.next.escrow).toMatchObject({ chain: "base", feeBasisPoints: 200, deployments: [prize] });
  });
});
