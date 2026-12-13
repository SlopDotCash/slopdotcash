import { describe, expect, it } from "vitest";
import { bountyChainOf, type BountyProject } from "../src/screens/funding/awards/bounty.schema.ts";

function project(chain: string | undefined, network: string | null): BountyProject {
  return {
    id: "proj",
    slug: "proj",
    securityBounty: {
      amount: { network },
      intake: { repository: "owner/repo" },
      settlement: { ...(chain === undefined ? {} : { chain }), deployments: [] },
    },
  };
}

describe("bountyChainOf", () => {
  it(`names the amount network when the settlement chain is blank, and no chain when both are blank (spec/security/program.md, "Funding state comes only from a fresh finalized bounty-vault snapshot")`, () => {
    expect(bountyChainOf(project("", "base"))).toBe("base");
    expect(bountyChainOf(project("  ", "base"))).toBe("base");
    expect(bountyChainOf(project(" base ", "solana"))).toBe("base");
    expect(bountyChainOf(project("base", "solana"))).toBe("base");
    expect(bountyChainOf(project(undefined, null))).toBeNull();
    expect(bountyChainOf(project("", ""))).toBeNull();
  });
});
