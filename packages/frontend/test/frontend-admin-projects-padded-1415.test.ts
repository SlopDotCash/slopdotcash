// spec/backend/projects.md, "Administrators hold, delist, change the steward or place a project"
import { describe, expect, it } from "vitest";
import { adminProjectsOf } from "../src/screens/admin/projects.ts";

const listed = (pad: (value: string) => string) => [
  {
    id: pad("demo"),
    status: pad("active"),
    revision: 1,
    manifestSha256: pad("abc123"),
    updatedAt: pad("2026-12-22T00:00:00Z"),
    enforcement: { state: pad("clear"), decisionRequired: false },
    manifest: {
      [pad("name")]: pad("Demo"),
      [pad("slug")]: pad("demo"),
      [pad("listingTier")]: pad("featured"),
      [pad("repositories")]: [{ [pad("id")]: pad("Owner/Repo") }, { id: "Owner/Repo" }, { id: "   " }],
      [pad("reward")]: { [pad("kind")]: pad("monthly-pool"), [pad("chain")]: pad("base") },
      [pad("rewardAsset")]: { [pad("network")]: pad("base"), [pad("kind")]: pad("token"), [pad("address")]: pad("0xasset"), [pad("symbol")]: pad("TOK"), decimals: 6 },
      [pad("contribution")]: { [pad("approvedScope")]: pad("Scope text") },
    },
  },
] as never;
const padded = (value: string) => ` ${value} `;
const plain = (value: string) => value;
const read = (pad: (value: string) => string) => {
  const projects = adminProjectsOf(listed(pad));
  return projects?.map(({ raw: _raw, ...project }) => project);
};

describe("listed project recording spelling", () => {
  it("reads a padded listed project the same as an ordinary one", () => {
    expect(read(padded)).toEqual(read(plain));
    const projects = read(plain);
    expect(projects?.[0]?.id).toBe("demo");
    expect(projects?.[0]?.status).toBe("active");
    expect(projects?.[0]?.manifest.repositories).toEqual([{ id: "Owner/Repo" }]);
    expect(projects?.[0]?.manifest.rewardAsset?.kind).toBe("token");
    expect(projects?.[0]?.manifest.contribution).toEqual({ approvedScope: "Scope text" });
  });

  it("still hides the list for a genuinely malformed manifest", () => {
    expect(adminProjectsOf([{ manifest: { name: 1 } }] as never)).toBeUndefined();
    expect(adminProjectsOf([] as never)).toEqual([]);
  });
});
