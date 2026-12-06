// spec/frontend/projections.md, "Pool funding is Funded, Withdrawn or points only"; spec/security/program.md, "Receipt terms come only from the open published revision"
import { periodContaining } from "@repo/settlement/kernels/calendar";
import { projectRewardSummaries, type RewardSummary } from "../../kernels/rewardSummary.ts";
import { vectors } from "../../kernels/vectors.ts";
import { bountyProject, project, unpromised } from "./fixtures.ts";
import type { ShownProject } from "./project.schema.ts";
import { projectFunding, projectListing, shownPool } from "./summary.ts";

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

function projectPageSecurityOpen(closesAt: string | null): boolean {
  const shownProject: ShownProject = {
    ...bountyProject,
    securityBounty: bountyProject.securityBounty === undefined ? undefined : { ...bountyProject.securityBounty, closesAt },
  };
  return projectListing({
    project: shownProject,
    read: { status: "Current", vaults: [{ ...vault, freeBalance: 100_000_000n, totalGrossWithdrawn: 0n, monthStarts: [] }] },
    networkPays: () => true,
    nowMs: decemberMs,
  }).securityOpen;
}

// spec/security/program.md, "Receipt terms come only from the open published revision"
export const anExpiredBountyReadsClosedOnTheProjectPage = vectors<string | null, boolean>(
  [
    [null, true],
    ["2999-01-01T00:00:00.000Z", true],
    ["2000-01-01T00:00:00.000Z", false],
  ],
  projectPageSecurityOpen,
);
