// spec/settlement/prizeSigner.md, "A prize vault is never a project's monthly vault"; spec/frontend/projectLinks.md, "The project page names each vault network once, with its asset only when every vault on it agrees, and shows the website and X account only when present"; spec/frontend/projections.md, "An owner's honor-system promise shows this month's amount as promised, never as vault-backed"; spec/frontend/projections.md, "Award, funding and settlement status are independent facts"; spec/backend/projects.md, "A reward asset is named only on a monthly pool, and a project record naming one on another reward is not read"
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { promiseWarning } from "../gen/frontend__projections.ts";
import { deploymentsOf, fundingProjectOf } from "../src/screens/funding/vault/project.schema.ts";
import { ProjectLinks } from "../src/screens/projects/ProjectLinks.tsx";
import { projectOf } from "../src/screens/projects/project.schema.ts";
import { projectFunding, projectPromiseOf } from "../src/screens/projects/summary.ts";
import { vaultStateLabel } from "../src/screens/public/funding.ts";

const nowMs = Date.parse("2026-12-10T12:00:00.000Z");
const reviewed = {
  asset: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
  owner: "0x00000000000000000000000000000000000000a1",
  identityAuthority: "0x00000000000000000000000000000000000000a2",
  feeRecipient: "0x00000000000000000000000000000000000000a3",
  registrar: "0x00000000000000000000000000000000000000a4",
  factory: "0x00000000000000000000000000000000000000a5",
  factoryCodeSha256: "c".repeat(64),
  codeSha256: "d".repeat(64),
  bindingDelaySeconds: "0",
};
const escrowVault = { network: "base-mainnet", vault: "0x5e1f0000000000000000000000000000000000aa", ...reviewed };
const prizeVault = { network: "base-mainnet", vault: "0x5e1f0000000000000000000000000000000000bb", ...reviewed, kind: "prize", prizeId: `0x${"ab".repeat(32)}` };

function manifest(deployments: ReadonlyArray<Readonly<Record<string, unknown>>>) {
  return {
    id: "slop",
    slug: "slop",
    name: "Slop",
    description: "Paid open source work, scored by accepted outcomes.",
    status: "active",
    steward: { displayName: "Slop Labs", github: { profileUrl: "https://github.com/slopdotcash" } },
    links: { repository: "https://github.com/slopdotcash/slop" },
    repositories: [{ id: "slopdotcash/slop" }],
    reward: { kind: "monthly-pool", chain: "base", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", honorSystem: true },
    escrow: { chain: "base", deployments },
  };
}

function shown(deployments: ReadonlyArray<Readonly<Record<string, unknown>>>) {
  const project = projectOf(manifest(deployments));
  if (project === undefined) throw new Error("the project record did not decode");
  return project;
}

describe("A prize vault recorded beside the escrow is never read as the project's vault", () => {
  it("the project page's vault list, promise and vault label leave the prize vault out", () => {
    const project = shown([escrowVault, prizeVault]);
    const read = { status: "Current" as const, vaults: [{ network: escrowVault.network, vault: escrowVault.vault, freeBalance: 0n, totalGrossWithdrawn: 0n, monthStarts: [] }] };
    const networkPays = () => true;
    const funding = projectFunding({ project, read, networkPays, nowMs });
    const promise = projectPromiseOf({ project, funding, read, networkPays });
    const prizeOnly = shown([prizeVault]);
    expect({
      deployments: project.deployments,
      promise: promiseWarning(promise),
      prizeOnly: prizeOnly.deployments,
      prizeOnlyLabel: vaultStateLabel({ ...prizeOnly, funding: funding.facts, escrow: { deployments: prizeOnly.deployments } }, networkPays),
    }).toEqual({
      deployments: [{ network: escrowVault.network, vault: escrowVault.vault }],
      promise: "PromisedNotVaulted",
      prizeOnly: [],
      prizeOnlyLabel: "Not set up",
    });
  });

  it("the owner's funding screen offers no prize vault as the project vault", () => {
    const both = fundingProjectOf(manifest([escrowVault, prizeVault]));
    const prizeOnly = fundingProjectOf(manifest([prizeVault]));
    expect({
      both: both === undefined ? undefined : deploymentsOf(both).map((deployment) => deployment.vault),
      prizeOnly: prizeOnly === undefined ? undefined : deploymentsOf(prizeOnly).map((deployment) => deployment.vault),
    }).toEqual({ both: [escrowVault.vault], prizeOnly: [] });
  });

  it("the project page's chain line leaves the prize vault out", () => {
    const otherAsset = "0x00000000000000000000000000000000000000c1";
    const chainLine = (deployments: ReadonlyArray<Readonly<Record<string, unknown>>>) => renderToStaticMarkup(createElement(ProjectLinks, { record: manifest(deployments) }));
    expect({
      prizeOnly: chainLine([prizeVault]),
      otherAssetPrize: chainLine([escrowVault, { ...prizeVault, asset: otherAsset }]),
    }).toEqual({
      prizeOnly: "",
      otherAssetPrize: '<p class="text-foreground">Chain: Base (USDC)</p>',
    });
  });
});

describe("A project record reads a reward asset only on a monthly pool", () => {
  it("reads a monthly pool with or without a reward asset and an external prize share without one, and refuses an external prize share that names one", () => {
    const token = { kind: "token", network: "base", address: "0x00000000000000000000000000000000000000c1", symbol: "TINY", decimals: 6 };
    const prizeShare = { kind: "external-prize-share", monthlyCapMinor: "0", monthlyCapDisplay: "$0 platform pool", chain: null };
    const read = (fields: Readonly<Record<string, unknown>>) => {
      const project = projectOf({ ...manifest([escrowVault]), ...fields });
      return project === undefined ? "refused" : (project.rewardAsset?.symbol ?? "none");
    };
    expect({
      pool: read({}),
      poolWithAsset: read({ rewardAsset: token }),
      prizeShare: read({ reward: prizeShare }),
      prizeShareWithAsset: read({ reward: prizeShare, rewardAsset: token }),
    }).toEqual({ pool: "none", poolWithAsset: "TINY", prizeShare: "none", prizeShareWithAsset: "refused" });
  });
});
