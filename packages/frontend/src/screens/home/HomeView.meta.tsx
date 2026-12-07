import { expect, screen } from "storybook/test";
import type { ComponentMeta } from "vibestack/stories";
import { standingsSummary, summaryNowMs } from "../points/fixtures.ts";
import { copied, current, failed, listed, manyCommunity, origin, pool } from "./fixtures.ts";
import type { HomeViewProps } from "./HomePage.tsx";

const fresh = { summary: current(standingsSummary(summaryNowMs - 3 * 3_600_000 - 60_000)), nowMs: summaryNowMs };

const loadingFunding = listed.map((project) => ({ ...project, funding: { ...project.funding, read: "PoolLoading" as const } }));

export const meta: ComponentMeta<HomeViewProps> = {
  args: { projects: current(listed), funding: "PoolCurrent", view: "FundedProjects", onView: () => undefined, standings: fresh, origin, journey: "Contributor", onJourney: () => undefined, onCopy: copied },
  examples: {
    Maintainer: { journey: "Maintainer" },
    DiscoveryFailed: { projects: failed() },
    FundingLoading: { projects: current(loadingFunding), funding: "PoolLoading" },
    NoProjects: { projects: current([]) },
    CommunityPages: { projects: current(manyCommunity) },
    FeaturedOnly: { projects: current([pool]) },
    AllProjects: { projects: current(listed), view: "AllProjects" },
    StandingsStale: { standings: { ...fresh, summary: current(standingsSummary(summaryNowMs - 24 * 3_600_000)) } },
    StandingsUncollected: { standings: { ...fresh, summary: current(standingsSummary(undefined)) } },
    StandingsFailed: { standings: { ...fresh, summary: failed() } },
  },
  play: {
    // spec/frontend/presentation.md, "Home shows the top ten public contributors only while the standings were collected within the last 24 hours"; spec/frontend/projections.md, "A public ranking leaves out the owner accounts and ranks everyone else among themselves"
    Default: async () => {
      const standings = screen.getByRole("region", { name: "Top contributors" });
      await expect([standings.textContent?.includes("Updated 3 h ago"), standings.textContent?.includes("LalaLune"), standings.textContent?.includes("ShawMakesMagic"), screen.getAllByRole("row").length]).toEqual([true, false, false, 4]);
    },
    // spec/frontend/presentation.md, "Home shows the top ten public contributors only while the standings were collected within the last 24 hours"
    StandingsStale: async () => {
      await expect(screen.queryByRole("region", { name: "Top contributors" })).toBeNull();
    },
    // spec/frontend/presentation.md, "Home shows the top ten public contributors only while the standings were collected within the last 24 hours"
    StandingsUncollected: async () => {
      await expect(screen.queryByRole("region", { name: "Top contributors" })).toBeNull();
    },
    // spec/frontend/presentation.md, "Home shows the top ten public contributors only while the standings were collected within the last 24 hours"
    StandingsFailed: async () => {
      await expect([screen.queryByRole("region", { name: "Top contributors" }), screen.queryByRole("button", { name: "Retry points" })]).toEqual([null, null]);
    },
  },
};
