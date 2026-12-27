// spec/frontend/projections.md, "Pool funding is Funded, Withdrawn or points only"
import { periodContaining } from "@repo/settlement/kernels/calendar";
import { projectRewardSummaries, type RewardSummary } from "../../kernels/rewardSummary.ts";
import { vectors } from "../../kernels/vectors.ts";
import { listedThisMonth } from "../../../gen/frontend__poolListing.ts";
import { bountyProject, project } from "./fixtures.ts";
import type { ShownProject } from "./project.schema.ts";
import { mergeIndexValid, projectFunding, projectListing, shownPool } from "./summary.ts";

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
  return projectRewardSummaries(shownPool(shownProject, funding));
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

// spec/frontend/projections.md, "The merge line stays hidden until a repository is read, and a failed read shows its date"
const mergeRowWithMedian = (medianHoursToMerge: number | null) => ({
  repository: "slopdotcash/slop",
  observedAt: "2026-11-17T06:00:00.000Z",
  lastAttemptFailed: false,
  lastMergedAt: "2026-11-16T18:00:00.000Z",
  waitingOutside: 2,
  waitingCapped: false,
  mergedOutsideLast30Days: 9,
  medianHoursToMerge,
  openOutside: 6,
  openOutsideCapped: false,
});

export const aMergeIndexWithNoFiniteMedianIsNotValid = vectors<number | null, boolean>([
  [20, true],
  [0, true],
  [null, true],
  [Number.POSITIVE_INFINITY, false],
  [Number.NEGATIVE_INFINITY, false],
  [Number.NaN, false],
  [-1, false],
], (medianHoursToMerge) => mergeIndexValid(new Map([["slop", [mergeRowWithMedian(medianHoursToMerge)]]])));
