// spec/backend/projects.md, "Administrators hold, delist, change the steward or place a project"
import { describe, expect, it } from "vitest";
import { adminProjectsOf } from "../src/screens/admin/projects.ts";

const listed = (pad: (value: string) => string) => [{
  id: pad("demo"),
  status: pad("active"),
  revision: 3,
  manifestSha256: pad("abc123"),
  updatedAt: pad("2026-12-22T05:15:00.000Z"),
  enforcement: { state: "clear", decisionRequired: false },
  manifest: {
    name: pad("Demo"),
    slug: pad("demo"),
    listingTier: pad("listed"),
    repositories: [{ id: pad("Owner/Repo") }],
    reward: { kind: pad("monthly-pool"), chain: pad("base") },
    rewardAsset: { network: pad("base"), kind: "stablecoin", address: pad("0xasset"), symbol: pad("USDC"), decimals: 6 },
  },
}] as never;
const shown = (pad: (value: string) => string) => adminProjectsOf(listed(pad))?.map(({ raw: _raw, ...project }) => project);

describe("listed project recording spelling", () => {
  it("reads a padded listed project the same as an ordinary one", () => {
    expect(shown((value) => ` ${value} `)).toEqual(shown((value) => value));
    expect(shown((value) => value)?.[0]?.id).toBe("demo");
  });

  it("still reads a manifest that does not decode as no projects at all", () => {
    expect(adminProjectsOf([{ manifest: { name: 7 } }] as never)).toBeUndefined();
  });
});
