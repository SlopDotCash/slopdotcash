// spec/settlement/prizeSigner.md, "A prize vault is never a project's monthly vault"; spec/backend/projects.md, "Owner revisions publish at once against the expected revision"
import { describe, expect, it } from "vitest";
import { isAssetFixed } from "../src/screens/setup/update/revision.ts";

const citation =
  'spec/settlement/prizeSigner.md, "A prize vault is never a project\'s monthly vault"; spec/backend/projects.md, "Owner revisions publish at once against the expected revision"';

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
});
