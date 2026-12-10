// spec/frontend/projections.md, "Pool funding is Funded, Withdrawn or points only"
import type { WorkItem } from "@repo/points/client";
import { periodContaining } from "@repo/settlement/kernels/calendar";
import { projectRewardSummaries, type RewardSummary } from "../../kernels/rewardSummary.ts";
import { vectors } from "../../kernels/vectors.ts";
import { listedThisMonth } from "../../../gen/frontend__poolListing.ts";
import { bountyProject, project, unpromised } from "./fixtures.ts";
import type { ShownProject } from "./project.schema.ts";
import { projectFunding, projectListing, shownPool, suggestedWork } from "./summary.ts";

interface Case {
  readonly monthlyCapMinor: bigint;
  readonly monthlyCapDisplay: string;
  readonly cycleCaps: ShownProject["reward"]["cycleCaps"];
  readonly freeBalance: bigint;
}

const decemberMs = Date.parse("2026-12-10T12:00:00.000Z");
const vault = { network: "base-mainnet", vault: "0x5e1f0000000000000000000000000000000000aa" };
const monthStart = { period: periodContaining(decemberMs / 1000), freeBalance: 900_000_000n, totalGrossWithdrawn: 0n, blockTime: Date.parse("2026-12-01T00:10:00.000Z") / 1000 };

function summaries({ monthlyCapMinor, monthlyCapDisplay, cycleCaps, freeBalance }: Case): RewardSummary[] {
  const shownProject: ShownProject = { ...project, reward: { ...project.reward, monthlyCapMinor, monthlyCapDisplay, cycleCaps } };
  const funding = projectFunding({
    project: shownProject,
    read: { status: "Current", vaults: [{ ...vault, freeBalance, totalGrossWithdrawn: 0n, monthStarts: [monthStart] }] },
    networkPays: () => true,
    nowMs: decemberMs,
  });
  return projectRewardSummaries(shownPool(shownProject, funding, unpromised(funding)));
}

export const aFundedPoolShowsThisMonthsAmount = vectors<Case, RewardSummary[]>(
  [
    [{ monthlyCapMinor: 500_000_000n, monthlyCapDisplay: "$500", cycleCaps: [{ cycleId: "2026-12", monthlyCapMinor: 900_000_000n }], freeBalance: 900_000_000n }, [{ kind: "monthly-pool", amount: "$900" }]],
    [{ monthlyCapMinor: 0n, monthlyCapDisplay: "$0", cycleCaps: [{ cycleId: "2026-12", monthlyCapMinor: 900_000_000n }], freeBalance: 900_000_000n }, [{ kind: "monthly-pool", amount: "$900" }]],
    [{ monthlyCapMinor: 500_000_000n, monthlyCapDisplay: "$500", cycleCaps: [], freeBalance: 900_000_000n }, [{ kind: "monthly-pool", amount: "$500" }]],
    [{ monthlyCapMinor: 500_000_000n, monthlyCapDisplay: "$500", cycleCaps: [{ cycleId: "2026-12", monthlyCapMinor: 900_000_000n }], freeBalance: 100_000_000n }, [{ kind: "points-only" }]],
  ],
  summaries,
);

const closingBounty = (closesAt: string | null): ShownProject => {
  const { securityBounty } = bountyProject;
  return securityBounty === undefined ? bountyProject : { ...bountyProject, securityBounty: { ...securityBounty, closesAt } };
};

// spec/frontend/poolListing.md, "A project left out of the lists still opens by direct link and says why"; spec/security/program.md, "Receipt terms come only from the open published revision"
export const theInstallPanelReadsAProgramPastItsCloseAsClosed = vectors<ShownProject, boolean>([
  [closingBounty("2999-01-01T00:00:00.000Z"), true],
  [closingBounty(null), true],
  [closingBounty("2026-12-10T12:00:00.000Z"), false],
  [closingBounty("2000-01-01T00:00:00.000Z"), false],
], (shownProject) =>
  listedThisMonth(projectListing({
    project: shownProject,
    read: { status: "Current", vaults: [{ ...vault, freeBalance: 100_000_000n, totalGrossWithdrawn: 0n, monthStarts: [] }] },
    networkPays: () => true,
    nowMs: decemberMs,
  })));

const workItem = (repository: string): WorkItem => ({
  id: `${repository}#1`,
  kind: "issue",
  number: 1,
  title: "Work",
  url: `https://github.com/${repository}/issues/1`,
  repository,
  author: null,
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
  labels: [],
  priority: "normal",
  actionability: "actionable",
  isDraft: null,
  reviewDecision: null,
  activeReviewRequestCount: null,
  commentCount: 0,
  claim: { status: "unclaimed", source: "none", kind: null, actors: [], claimedAt: null },
  selection: { status: "candidate", reasons: [] },
  evidence: { status: "none", points: 0, maxPoints: 0, categories: [] },
  model: { status: "none", identifiers: [], machineMarkerCount: 0, invalidMarkerCount: 0, eligibleSourceCount: 0, validSourceCount: 0, missingSourceCount: 0, invalidSourceCount: 0, humanOnlySourceCount: 0, provenance: "none" },
});

// spec/frontend/views.md, "Suggested work lists the wanted issues first, unclaimed before taken, at most ten, and a failed wanted read leaves the suggestions as before"
export const suggestedWorkNamesARepositoryByAnyOfItsNames = vectors<string, string[]>(
  [
    ["elizaOS/eliza", ["https://github.com/elizaOS/eliza/issues/1"]],
    ["elizaos/eliza", ["https://github.com/elizaos/eliza/issues/1"]],
    ["ElizaOS/Eliza-Old", ["https://github.com/ElizaOS/Eliza-Old/issues/1"]],
    ["other/tool", []],
  ],
  (repository) =>
    suggestedWork(
      { issues: [workItem(repository)], pullRequests: [] },
      { repositories: [{ id: "elizaOS/eliza", aliases: ["elizaos/eliza-old"], githubUrl: "https://github.com/elizaOS/eliza" }] },
      [],
    ).map(({ url }) => url),
);

// spec/frontend/views.md, "Suggested work lists the wanted issues first, unclaimed before taken, at most ten, and a failed wanted read leaves the suggestions as before"
export const suggestedWorkDropsAWantedIssueNamedUnderAnotherAlias = vectors<readonly [string, string], string[]>(
  [
    [["org/old", "https://github.com/org/new/issues/1"], []],
    [["org/new", "https://github.com/org/old/issues/1"], []],
    [["Org/Old", "https://github.com/ORG/NEW/issues/1"], []],
    [["org/old", "https://github.com/org/new/issues/2"], ["https://github.com/org/old/issues/1"]],
    [["org/old", "https://github.com/other/tool/issues/1"], ["https://github.com/org/old/issues/1"]],
  ],
  ([repository, wantedUrl]) =>
    suggestedWork(
      { issues: [workItem(repository)], pullRequests: [] },
      { repositories: [{ id: "org/new", aliases: ["org/old"], githubUrl: "https://github.com/org/new" }] },
      [{ url: wantedUrl }],
    ).map(({ url }) => url),
);
