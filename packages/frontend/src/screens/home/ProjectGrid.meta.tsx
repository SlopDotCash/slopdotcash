import type { ComponentMeta } from "vibestack/stories";
import { configured, listed, longDescription, pool, tokenPool, unreadable } from "./fixtures.ts";
import { homeProjectOrder, homeProjects } from "./listing.ts";
import type { ProjectGridProps } from "./ProjectCards.tsx";

export const meta: ComponentMeta<ProjectGridProps> = {
  args: { projects: homeProjectOrder(homeProjects(listed, "AllProjects")) },
  examples: {
    Tagged: { projects: [pool, unreadable({ ...configured, id: "unverified-pool" }, "PoolFailed")] },
    Token: { projects: [tokenPool] },
    LongDescription: { projects: [unreadable(longDescription, "PoolFailed")] },
  },
};
