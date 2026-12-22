// spec/frontend/registry.md, "A page that acts on a project manifest needs a current registry and other pages show the last good registry labelled stale"
import { describe, expect, it } from "vitest";
import { projectTermsOf, repositoryRegistryOf } from "../src/reads/registryTerms.ts";

const project = (padded: boolean) => padded
  ? {
      id: " proj ",
      status: " Active ",
      listingTier: "featured",
      authority: { repositoryNodeId: " node-1 " },
      repositories: [{ id: " owner/repo ", aliases: [" old/repo ", " old/repo "], displayName: " Repo ", githubUrl: " https://github.com/owner/repo ", description: " A repo ", integrationBranch: " develop ", countsFrom: " 2026-12-01T00:00:00Z " }],
      skill: { sourcePath: " skills/proj " },
      escrow: { effectiveCycle: " 2026-12 ", chain: " base " },
      reward: {
        kind: " Monthly-Pool ",
        currency: " USDC ",
        chain: " base ",
        rewardStartAt: " 2026-12-01T00:00:00Z ",
        monthlyCapMinor: " 1000000 ",
        feeBasisPoints: 200,
        fundingState: " Committed ",
        cycleCaps: [{ cycleId: " 2026-12 ", monthlyCapMinor: " 2000000 " }],
        payoutExclusions: [{ actorId: " 42 ", relationship: " Owner ", fromCycle: " 2026-12 ", untilCycle: null }],
        maintainerShare: 500,
        maintainerShareHistory: [{ throughCycle: " 2026-11 ", basisPoints: 250 }],
      },
    }
  : {
      id: "proj",
      status: "active",
      listingTier: "featured",
      authority: { repositoryNodeId: "node-1" },
      repositories: [{ id: "owner/repo", aliases: ["old/repo"], displayName: "Repo", githubUrl: "https://github.com/owner/repo", description: "A repo", integrationBranch: "develop", countsFrom: "2026-12-01T00:00:00Z" }],
      skill: { sourcePath: "skills/proj" },
      escrow: { effectiveCycle: "2026-12", chain: "base" },
      reward: {
        kind: "monthly-pool",
        currency: "USDC",
        chain: "base",
        rewardStartAt: "2026-12-01T00:00:00Z",
        monthlyCapMinor: "1000000",
        feeBasisPoints: 200,
        fundingState: "committed",
        cycleCaps: [{ cycleId: "2026-12", monthlyCapMinor: "2000000" }],
        payoutExclusions: [{ actorId: "42", relationship: "owner", fromCycle: "2026-12", untilCycle: null }],
        maintainerShare: 500,
        maintainerShareHistory: [{ throughCycle: "2026-11", basisPoints: 250 }],
      },
    };

const boot = (padded: boolean) => ({ freshness: {}, projects: [project(padded)], error: undefined });

describe("registry project recording spelling", () => {
  it("carries a padded project the same as an ordinary one", () => {
    expect(repositoryRegistryOf(boot(true) as never)).toEqual(repositoryRegistryOf(boot(false) as never));
    expect(repositoryRegistryOf(boot(false) as never).targets).toHaveLength(1);
    expect(projectTermsOf(boot(true) as never)).toEqual(projectTermsOf(boot(false) as never));
    expect(projectTermsOf(boot(false) as never)).toHaveLength(1);
  });

  it("still carries no target for an unknown status", () => {
    const unknown = { freshness: {}, projects: [{ ...project(true), status: " Bogus " }], error: undefined };
    expect(repositoryRegistryOf(unknown as never).targets).toHaveLength(0);
  });
});
