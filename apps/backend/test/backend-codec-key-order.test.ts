// spec/backend/projects.md, "Owner revisions publish at once against the expected revision"
import { describe, expect, it } from "vitest";
import { projectState } from "../src/projects/store/codec.vibe";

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
const manifest = {
  id: "escrow-demo",
  status: "paused",
  listingTier: "community",
  steward: { github: { actorId: "51" } },
  authority: { repositoryId: "3101" },
  repositories: [{ id: "owner/escrow-demo", integrationBranch: "main" }],
  terms: { repositoryLicense: { state: "unknown", spdx: null, url: null, commitSha: null, fileSha256: null } },
  reward,
  funding: { addresses: [] },
};
const reorderedReward = Object.fromEntries(Object.entries(reward).reverse());
const rows = (nextReward: typeof reward) => ({
  project: undefined,
  applications: [],
  current: { ...manifest, reward: nextReward },
  revisions: [
    { kind: "Created", manifest, row: { revision: 1, created_at: "2026-11-01T00:00:00.000Z", actor_github_id: "51" } },
    { kind: "OwnerUpdate", manifest: { ...manifest, reward: nextReward }, row: { revision: 2, created_at: "2026-12-01T00:00:00.000Z", actor_github_id: "51" } },
  ],
}) as Parameters<typeof projectState>[0];
const facts = { administrators: [], month: 202612 };

describe("economic terms key order", () => {
  it('reordered reward keys do not start new economic terms (spec/backend/projects.md, "Owner revisions publish at once against the expected revision")', () => {
    expect(projectState(rows(reorderedReward as typeof reward), facts).economic).toEqual([]);
  });

  it('a changed reward amount still starts new economic terms (spec/backend/projects.md, "Owner revisions publish at once against the expected revision")', () => {
    expect(projectState(rows({ ...reward, monthlyCapMinor: "2000000000" }), facts).economic).toEqual([{ fromMonth: 202613, revision: 2 }]);
  });
});
