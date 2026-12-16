// spec/backend/projects.md, "Owner revisions publish at once against the expected revision"
import { describe, expect, it } from "vitest";
import { prospectiveFinancialChange } from "../src/projects/owner/manifest.vibe";

const reward = {
  kind: "monthly-pool",
  monthlyCapMinor: "1000000000",
  monthlyCapDisplay: "$1,000",
  chain: "base",
  currency: "USDC",
  committedMinor: "0",
  paymentMode: "disabled",
  fundingState: "pledged",
  rewardStartAt: "2026-11-01T00:00:00.000Z",
};
const funding = {
  mode: "direct-noncustodial",
  recordsPath: "funding/escrow-demo",
  disclosure: "Funds go directly to the project wallet. Slop does not hold or recover funds.",
  addresses: [{ network: "base", asset: "USDC", address: "0x1111111111111111111111111111111111111111", effectiveAt: "2026-11-01T00:00:00.000Z", replacedAt: null }],
};
const reordered = <T extends object>(value: T): T => Object.fromEntries(Object.entries(value).reverse()) as T;
const project = { share: 0, shareHistory: [], month: 202612 } as Parameters<typeof prospectiveFinancialChange>[3];

describe("prospective financial change key order", () => {
  it('reordered funding and reward keys are not a financial change (spec/backend/projects.md, "Owner revisions publish at once against the expected revision")', () => {
    const previous = { reward, funding };
    const next = { reward: reordered(reward), funding: { ...reordered(funding), addresses: funding.addresses.map(reordered) } };
    expect(prospectiveFinancialChange(previous, next, "2026-12-15T00:00:00.000Z", project, 51)).toEqual(next);
  });

  it('a changed funding value is still refused (spec/backend/projects.md, "Owner revisions publish at once against the expected revision")', () => {
    const previous = { reward, funding };
    const next = { reward, funding: { ...funding, recordsPath: "funding/other" } };
    expect(prospectiveFinancialChange(previous, next, "2026-12-15T00:00:00.000Z", project, 51)).not.toEqual(next);
  });
});
