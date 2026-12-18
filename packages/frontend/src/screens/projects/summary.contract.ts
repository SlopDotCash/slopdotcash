// spec/frontend/projections.md, "Pool funding is Funded, Withdrawn or points only"
import { periodContaining } from "@repo/settlement/kernels/calendar";
import { projectRewardSummaries, type RewardSummary } from "../../kernels/rewardSummary.ts";
import { vectors } from "../../kernels/vectors.ts";
import { listedThisMonth } from "../../../gen/frontend__poolListing.ts";
import { bountyProject, project, unpromised } from "./fixtures.ts";
import type { ShownProject } from "./project.schema.ts";
import { type DirectMonth, directMonths, projectFunding, projectListing, shownPool } from "./summary.ts";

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

// spec/frontend/projections.md, "Ordinary public payment rows require finalized evidence and a public account"
export const directMonthsCountOnlyReadableAmounts = vectors<
  ReadonlyArray<{ readonly contributionMonth: string; readonly amountMicro: string }>,
  ReadonlyArray<DirectMonth>
>(
  [
    [
      [
        { contributionMonth: "2026-12", amountMicro: "1500000" },
        { contributionMonth: "2026-12", amountMicro: "not-a-number" },
        { contributionMonth: "2026-11", amountMicro: "250000" },
      ],
      [
        { month: "2026-12", amountMicro: 1_500_000n, count: 1 },
        { month: "2026-11", amountMicro: 250_000n, count: 1 },
      ],
    ],
    [[{ contributionMonth: "2026-12", amountMicro: "-5" }], []],
  ],
  directMonths,
);
