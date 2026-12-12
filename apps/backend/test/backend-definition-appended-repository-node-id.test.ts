import { expect, it } from "vitest";
import { definitionProblem } from "../src/projects/owner/definition.ts";

function projectWithAppendedNodeId(nodeId: string) {
  const repository: Record<string, unknown> = {
    id: "owner/escrow-demo",
    displayName: "owner/escrow-demo",
    githubUrl: "https://github.com/owner/escrow-demo",
    description: "Research tooling repository.",
    integrationBranch: "main",
  };
  const appended = {
    id: "owner/escrow-demo-tools",
    displayName: "owner/escrow-demo-tools",
    githubUrl: "https://github.com/owner/escrow-demo-tools",
    description: "Research tooling repository.",
    integrationBranch: "main",
    githubId: "3102",
    nodeId,
    countsFrom: "2026-12-01T00:00:00.000Z",
  };
  return {
    schemaVersion: "1",
    id: "escrow-demo",
    slug: "escrow-demo",
    name: "Project escrow-demo",
    eyebrow: "Open-source project",
    headline: "Reproducible research tooling for everyone.",
    description: "Build and maintain reproducible research tooling.",
    listingTier: "community",
    status: "paused",
    steward: {
      displayName: "member-51",
      kind: "individual",
      github: { actorId: "51", nodeId: "U_51", login: "member-51", type: "User", profileUrl: "https://github.com/member-51" },
      website: null,
    },
    authority: { state: "unverified", reason: "missing-repository-proof", role: "project-steward", repositoryId: "3101", repositoryNodeId: "R_3101", proof: null },
    terms: {
      revision: "draft-1",
      effectiveAt: "2026-11-01T00:00:00.000Z",
      paymentTransfersIp: false,
      retroactive: false,
      receiptPolicy: { state: "pending-authority-activation", activatedAt: null, bindings: [] },
      copyright: { model: "unknown", claimedLegalHolder: null, notice: null, legalCapacity: null, governanceResolution: null },
      repositoryLicense: { state: "verified", spdx: "MIT", url: `https://github.com/owner/escrow-demo/blob/${"a".repeat(40)}/LICENSE`, commitSha: "a".repeat(40), fileSha256: "b".repeat(64) },
      inbound: { mode: "unknown", termsUrl: null, commitSha: null, fileSha256: null, version: null, acceptance: null },
      assignment: null,
      externalPrize: null,
    },
    repositories: [repository, appended],
    skill: { id: "contribute-to-escrow-demo", publishAtRoot: false, sourcePath: "skills/project-contributor-template", publicPath: "/projects/escrow-demo/skill.md" },
    reviewSkill: { id: "review-escrow-demo-contributions", sourcePath: "skills/project-reviewer-template" },
    rewardAsset: { network: "ethereum", kind: "stablecoin", address: "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48", symbol: "USDC", decimals: 6, chainId: "1", cluster: null, verifiedAt: "2026-11-01T00:00:00.000Z" },
    contribution: {
      approvedScope: "Bug fixes and documented features in the toolkit.",
      contributionGuide: "Branch from main and keep one change per pull request.",
      supportedTasks: "Reproduced bugs with a failing test.",
      requiredTests: "Run the test suite and attach the output.",
      reviewExpectations: "The failing test fails on the base and passes on the head.",
      securityContact: "security@example.org",
      closurePolicy: "Maintainers close duplicates.",
      maintainerNotes: "",
    },
    reward: { kind: "monthly-pool", currency: "USDC", chain: "ethereum", rewardStartAt: "2026-11-01T00:00:00.000Z", cycle: "calendar-month-utc", monthlyCapMinor: "1000000000", monthlyCapDisplay: "$1,000", committedMinor: "0", paymentMode: "disabled", feeBasisPoints: 100, unusedFunds: "rollover-without-cap-increase", fundingState: "pledged" },
    funding: { mode: "direct-noncustodial", disclosure: "Funds go directly to the project wallet. Slop does not hold or recover funds.", recordsPath: "funding/escrow-demo", addresses: [] },
    modelPolicy: { mode: "open-declared", disclosureRequired: true },
    links: { repository: "https://github.com/owner/escrow-demo", issues: "https://github.com/owner/escrow-demo/issues" },
  };
}


it('accepts a legacy appended repository node id under the shared charset rule (spec/backend/projects.md, "Appending a repository pauses the project and its work counts from next month")', () => {
  expect(definitionProblem(projectWithAppendedNodeId("MDEwOlJlcG9zaXRvcnkzMTAy"), {})).toBeUndefined();
});

it('accepts an appended repository with a GitHub node id (spec/backend/projects.md, "Appending a repository pauses the project and its work counts from next month")', () => {
  expect(definitionProblem(projectWithAppendedNodeId("R_3102"), {})).toBeUndefined();
});

it('refuses an appended repository node id that is not a GitHub node id (spec/backend/projects.md, "Appending a repository pauses the project and its work counts from next month")', () => {
  for (const nodeId of ["R 3102", "R/3102", "R_3102\n", " node", "R_3102 "]) {
    expect(definitionProblem(projectWithAppendedNodeId(nodeId), {})).toMatch(/project\.repositories\[1\]\.nodeId is invalid/);
  }
});
