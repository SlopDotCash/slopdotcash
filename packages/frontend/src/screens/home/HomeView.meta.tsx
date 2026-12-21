import { expect, screen } from "storybook/test";
import type { ComponentMeta } from "vibestack/stories";
import { copied, current, failed, listed, manyCommunity, origin, pool } from "./fixtures.ts";
import type { HomeViewProps } from "./HomePage.tsx";

const loadingFunding = listed.map((project) => ({ ...project, funding: { ...project.funding, read: "PoolLoading" as const } }));

export const meta: ComponentMeta<HomeViewProps> = {
  args: { projects: current(listed), funding: "PoolCurrent", view: "FundedProjects", onView: () => undefined, origin, journey: "Contributor", onJourney: () => undefined, onCopy: copied },
  examples: {
    Maintainer: { journey: "Maintainer" },
    DiscoveryFailed: { projects: failed() },
    FundingLoading: { projects: current(loadingFunding), funding: "PoolLoading" },
    NoProjects: { projects: current([]) },
    CommunityPages: { projects: current(manyCommunity) },
    FeaturedOnly: { projects: current([pool]) },
    AllProjects: { projects: current(listed), view: "AllProjects" },
  },
  play: {
    // spec/frontend/presentation.md, "Home shows no ranking of contributors"
    Default: async () => {
      await expect([screen.queryByRole("region", { name: "Top contributors" }), screen.queryByRole("columnheader", { name: "Points" })]).toEqual([null, null]);
    },
  },
};
