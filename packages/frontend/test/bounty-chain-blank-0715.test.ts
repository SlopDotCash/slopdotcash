// spec/security/program.md, "Funding state comes only from a fresh finalized bounty-vault snapshot"
import { describe, expect, it } from "vitest";
import { bountyChainOf, type BountyProject } from "../src/screens/funding/awards/bounty.schema.ts";

const project = (chain: string | undefined, network: string | null) =>
  ({
    id: "engine",
    slug: "engine",
    securityBounty: {
      amount: { network },
      intake: { repository: "acme/engine" },
      settlement: { chain, deployments: [] },
    },
  }) as unknown as BountyProject;

describe("bountyChainOf", () => {
  it("falls back to the amount network when the settlement chain is blank", () => {
    expect(bountyChainOf(project("", "base"))).toBe("base");
    expect(bountyChainOf(project("  ", "solana"))).toBe("solana");
    expect(bountyChainOf(project(undefined, "base"))).toBe("base");
    expect(bountyChainOf(project("solana", "base"))).toBe("solana");
    expect(bountyChainOf(project("", null))).toBeNull();
  });
});
