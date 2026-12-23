import type { ComponentMeta } from "vibestack/stories";
import { configured, listed, longDescription, pool, tokenPool, unreadable } from "./fixtures.ts";
import { homeProjectOrder, homeProjects } from "./listing.ts";
import type { ProjectGridProps } from "./ProjectCards.tsx";

export const meta: ComponentMeta<ProjectGridProps> = {
  args: { projects: homeProjectOrder(homeProjects(listed, "FundedProjects")) },
  examples: {
    Tagged: { projects: [pool, configured, unreadable({ ...configured, id: "unverified-pool" }, "PoolFailed")] },
    Token: { projects: [tokenPool] },
    LongDescription: { projects: [unreadable(longDescription, "PoolFailed")] },
  },
};
