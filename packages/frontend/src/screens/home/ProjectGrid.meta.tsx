import type { ComponentMeta } from "vibestack/stories";
import { configured, listed, longDescription, pool, promised, tokenPool, unreadable, unverified } from "./fixtures.ts";
import { homeProjectOrder, homeProjects } from "./listing.ts";
import type { ProjectGridProps } from "./ProjectCards.tsx";

export const meta: ComponentMeta<ProjectGridProps> = {
  args: { projects: homeProjectOrder(homeProjects(listed, "FundedProjects")) },
  examples: {
    Tagged: { projects: [pool, ...[promised, configured, unverified].map((project) => unreadable(project, "PoolFailed"))] },
    Token: { projects: [tokenPool] },
    LongDescription: { projects: [unreadable(longDescription, "PoolFailed")] },
  },
};
