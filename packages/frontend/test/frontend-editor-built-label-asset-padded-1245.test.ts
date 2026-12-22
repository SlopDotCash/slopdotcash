// spec/backend/projects.md, "Administrators hold, delist, change the steward or place a project"
import { describe, expect, it } from "vitest";
import { builtManifest, changeLabel, initialAsset } from "../src/screens/admin/editor.ts";

const skill = {
  approvedScope: "", contributionGuide: "", supportedTasks: "", requiredTests: "",
  reviewExpectations: "", securityContact: "", closurePolicy: "", maintainerNotes: "",
};
const project = (pad: (value: string) => string) => ({
  manifest: {
    reward: { kind: "monthly-pool", chain: pad("solana") },
    rewardAsset: { network: pad("base"), kind: pad("stablecoin"), address: pad("0xasset"), symbol: pad("USDC") },
  },
  raw: {},
}) as never;
const draft = (pad: (value: string) => string) => ({
  text: JSON.stringify({ name: "Demo", reward: { kind: pad("monthly-pool") } }),
  skill,
  asset: { network: "base", kind: "stablecoin", address: "", symbol: "" },
  assetSelected: true,
  status: pad("active"),
  reason: "",
}) as never;
const bareProject = { manifest: { reward: { kind: "monthly-pool", chain: "base" } }, raw: {} } as never;

describe("project draft recording spelling", () => {
  it("builds a padded draft the same as an ordinary one", () => {
    expect(builtManifest(bareProject, draft((value) => ` ${value} `))).toEqual(builtManifest(bareProject, draft((value) => value)));
    const built = builtManifest(bareProject, draft((value) => value));
    expect(built.kind).toBe("manifest");
    if (built.kind === "manifest") expect(built.manifest.status).toBe("active");
  });

  it("labels a padded or capitalised changed field the same as an ordinary one", () => {
    expect(changeLabel(" listingTier ")).toBe(changeLabel("listingTier"));
    expect(changeLabel("ListingTier")).toBe("Discovery placement");
    expect(changeLabel(" customField ")).toBe("custom Field");
  });

  it("opens a padded stored asset the same as an ordinary one", () => {
    expect(initialAsset(project((value) => ` ${value} `))).toEqual(initialAsset(project((value) => value)));
    expect(initialAsset(project((value) => value))).toEqual({ network: "base", kind: "stablecoin", address: "0xasset", symbol: "USDC" });
  });
});
