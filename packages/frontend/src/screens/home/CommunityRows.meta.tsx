import type { ComponentMeta } from "vibestack/stories";
import type { CommunityRowsProps } from "./CommunityRows.tsx";
import { configured, manyCommunity, unreadable } from "./fixtures.ts";

export const meta: ComponentMeta<CommunityRowsProps> = {
  args: { projects: manyCommunity },
  examples: { OnePage: { projects: manyCommunity.slice(0, 4) }, Tagged: { projects: [configured, unreadable({ ...configured, id: "unverified-pool" }, "PoolFailed")] } },
};
