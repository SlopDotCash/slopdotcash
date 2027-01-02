import type { ComponentMeta } from "vibestack/stories";
import { funded, pointsOnly, unread } from "../../home/fixtures.ts";
import type { SlopStandingProps } from "./SlopStanding.tsx";

const beforeStart = Date.UTC(2027, 0, 5);
const afterStart = Date.UTC(2027, 0, 20);

export const meta: ComponentMeta<SlopStandingProps> = {
  args: { facts: { securityOpen: false, pool: pointsOnly }, nowMs: afterStart, fundHref: "/projects/token-pool/fund" },
  examples: {
    BeforeTheStart: { nowMs: beforeStart },
    OnFundPage: { fundHref: undefined },
    Funded: { facts: { securityOpen: false, pool: funded(5_000_000n) } },
    Unread: { facts: { securityOpen: false, pool: unread(5_000_000n) } },
  },
};
