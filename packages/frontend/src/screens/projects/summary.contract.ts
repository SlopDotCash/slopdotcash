// spec/frontend/projections.md, "Pool funding is Funded, Withdrawn or points only"
import { periodContaining } from "@repo/settlement/kernels/calendar";
import { projectRewardSummaries, type RewardSummary } from "../../kernels/rewardSummary.ts";
import { vectors } from "../../kernels/vectors.ts";
import { listedThisMonth } from "../../../gen/frontend__poolListing.ts";
import { bountyProject, project, unpromised } from "./fixtures.ts";
import { projectOf, type ShownProject } from "./project.schema.ts";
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

const listedRecord = (closesAt: string | null) => ({
  id: "demo",
  slug: "demo",
  name: "Demo",
  description: "Demo project",
  status: "active",
  listingTier: "community",
  steward: { displayName: "Demo Labs", github: { profileUrl: "https://github.com/demo" } },
  links: { repository: "https://github.com/demo/demo" },
  repositories: [{ id: "demo/demo" }],
  reward: { kind: "monthly-pool", monthlyCapMinor: "0", monthlyCapDisplay: "$0" },
  securityBounty: { rewardMode: "separate", status: "open", eligibility: "in-scope-security", amount: { decimals: 6, grossMinor: "10000000000" }, funding: { state: "pledged" }, capacity: { closesAt } },
});

// spec/frontend/views.md, "An open security bounty reads closed from its exact UTC close time, and a close time that is not one closes it without hiding the project"
export const anUnreadableCloseTimeClosesTheBountyAndKeepsTheProject = vectors<string | null, RewardSummary[] | undefined>([
  ["2999-01-01T00:00:00.000Z", [{ kind: "security-bounty", amount: "$10k", status: "open", eligibility: "in-scope-security" }]],
  [null, [{ kind: "security-bounty", amount: "$10k", status: "open", eligibility: "in-scope-security" }]],
  ["2999-01-01", [{ kind: "security-bounty", amount: "$10k", status: "closed", eligibility: "in-scope-security" }]],
  ["2999-01-01T00:00:00Z", [{ kind: "security-bounty", amount: "$10k", status: "closed", eligibility: "in-scope-security" }]],
  ["2999-02-30T00:00:00.000Z", [{ kind: "security-bounty", amount: "$10k", status: "closed", eligibility: "in-scope-security" }]],
], (closesAt) => {
  const shown = projectOf(listedRecord(closesAt));
  return shown && projectRewardSummaries(shown);
});
