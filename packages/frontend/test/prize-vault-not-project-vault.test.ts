// spec/settlement/prizeSigner.md, "A prize vault is never a project's monthly vault"; spec/frontend/projectLinks.md, "The project page names each vault network once, with its asset only when every vault on it agrees, and shows the website and X account only when present"; spec/frontend/projections.md, "An owner's honor-system promise shows this month's amount as promised, never as vault-backed"; spec/frontend/projections.md, "Award, funding and settlement status are independent facts"; spec/frontend/projections.md, "A project's authority proof names the proof file at its commit in the primary repository"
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

describe("A project's authority proof names the proof file at its commit in the primary repository", () => {
  const sha = "a".repeat(40);
  const proven = (proof: unknown, repositories: ReadonlyArray<Readonly<Record<string, unknown>>> = [{ id: "slopdotcash/slop", aliases: ["slopdotcash/old-slop"] }, { id: "slopdotcash/other" }]) =>
    projectOf({ ...manifest([escrowVault]), repositories, authority: { proof } }) !== undefined;
  const at = (path: string) => ({ commitSha: sha, url: `https://github.com${path}` });

  it("reads the registry's proofs, compared by their parsed path, and an unverified project", () => {
    expect({
      exact: proven(at(`/slopdotcash/slop/blob/${sha}/.github/slop-project.json`)),
      alias: proven(at(`/slopdotcash/old-slop/blob/${sha}/.github/slop-project.json`)),
      query: proven(at(`/slopdotcash/slop/blob/${sha}/.github/slop-project.json?plain=1`)),
      dotSegment: proven(at(`/slopdotcash/slop/blob/${sha}/docs/../.github/slop-project.json`)),
      nullProof: proven(null),
      absent: projectOf(manifest([escrowVault])) !== undefined,
    }).toEqual({ exact: true, alias: true, query: true, dotSegment: true, nullProof: true, absent: true });
  });

  it("refuses a proof for another repository, ref, file, host or commit", () => {
    expect({
      secondRepository: proven(at(`/slopdotcash/other/blob/${sha}/.github/slop-project.json`)),
      foreign: proven(at(`/other/other/blob/${sha}/.github/slop-project.json`)),
      branch: proven(at("/slopdotcash/slop/blob/main/.github/slop-project.json")),
      otherFile: proven(at(`/slopdotcash/slop/blob/${sha}/README.md`)),
      otherHost: proven({ commitSha: sha, url: `https://example.com/slopdotcash/slop/blob/${sha}/.github/slop-project.json` }),
      shortCommit: proven({ commitSha: "a".repeat(7), url: `https://github.com/slopdotcash/slop/blob/${"a".repeat(7)}/.github/slop-project.json` }),
      noCommit: proven({ url: `https://github.com/slopdotcash/slop/blob/${sha}/.github/slop-project.json` }),
      empty: proven({}),
    }).toEqual({ secondRepository: false, foreign: false, branch: false, otherFile: false, otherHost: false, shortCommit: false, noCommit: false, empty: false });
  });
});
