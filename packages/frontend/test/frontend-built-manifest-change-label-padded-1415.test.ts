// spec/backend/projects.md, "Administrators hold, delist, change the steward or place a project"
import { describe, expect, it } from "vitest";
import { builtManifest, changeLabel } from "../src/screens/admin/editor.ts";

const project = { manifest: {}, raw: {} } as never;
const draft = (pad: (value: string) => string) => ({
  text: JSON.stringify({
    [pad("name")]: "Demo",
    [pad("reward")]: { [pad("kind")]: pad("monthly-pool") },
    [pad("escrow")]: { [pad("chain")]: "old" },
    [pad("skill")]: {},
    [pad("reviewSkill")]: {},
  }),
  skill: { [pad("approvedScope")]: "Scope text here" },
  asset: { network: pad("base"), kind: pad("stablecoin"), address: "", symbol: "" },
  assetSelected: true,
  status: pad("held"),
  reason: "",
}) as never;
const padded = (value: string) => ` ${value} `;
const plain = (value: string) => value;

describe("built manifest recording spelling", () => {
  it("builds a padded draft the same as an ordinary one", () => {
    expect(builtManifest(project, draft(padded))).toEqual(builtManifest(project, draft(plain)));
    const built = builtManifest(project, draft(plain));
    expect(built.kind).toBe("manifest");
    if (built.kind === "manifest") {
      expect(built.manifest.status).toBe("held");
      expect((built.manifest.contribution as Record<string, string>).approvedScope).toBe("Scope text here");
      expect((built.manifest.reward as Record<string, string>).chain).toBe("base");
      expect((built.manifest.rewardAsset as Record<string, string>).network).toBe("base");
    }
    const controlled = { ...draft(plain), text: '{ " status ": "held" }' } as never;
    expect(builtManifest(project, controlled).kind).toBe("invalid");
  });

  it("labels a padded or capitalised changed field the same as an ordinary one", () => {
    expect(changeLabel(" Name ")).toBe("Project name");
    expect(changeLabel("ListingTier")).toBe("Discovery placement");
    expect(changeLabel(" rewardAsset ")).toBe("Reward asset");
    expect(changeLabel(" customField ")).toBe("custom Field");
    expect(changeLabel(" constructor ")).toBe("constructor");
    expect(changeLabel("name")).toBe("Project name");
  });
});
