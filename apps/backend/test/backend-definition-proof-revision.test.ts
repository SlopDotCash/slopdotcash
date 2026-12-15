import { expect, it } from "vitest";
import { definitionProblem } from "../src/projects/owner/definition.ts";

function project() {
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
    repositories: [{ id: "owner/escrow-demo", displayName: "owner/escrow-demo", githubUrl: "https://github.com/owner/escrow-demo", description: "Research tooling repository.", integrationBranch: "main" }],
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

function activeProject(proofRevision: string) {
  const candidate = project();
  const sha = "a".repeat(40);
  candidate.status = "active";
  candidate.authority = {
    state: "verified",
    reason: null,
    role: "project-steward",
    repositoryId: "3101",
    repositoryNodeId: "R_3101",
    proof: {
      commitSha: sha,
      fileSha256: "c".repeat(64),
      policyRevision: proofRevision,
      url: `https://github.com/owner/escrow-demo/blob/${sha}/.github/slop-project.json`,
      verifiedAt: "2026-11-01T00:00:00.000Z",
    },
  } as never;
  candidate.terms.receiptPolicy = {
    state: "active",
    activatedAt: "2026-11-01T00:00:00.000Z",
    bindings: [{
      activatedAt: "2026-11-01T00:00:00.000Z",
      inboundTermsSha256: "d".repeat(64),
      licenseSha256: "b".repeat(64),
      policyRevision: "draft-1",
      prizeRulesSha256: null,
    }],
  } as never;
  candidate.terms.inbound = {
    mode: "license",
    termsUrl: `https://github.com/owner/escrow-demo/blob/${sha}/LICENSE`,
    commitSha: sha,
    fileSha256: "d".repeat(64),
    version: "1",
    acceptance: "By contributing you agree.",
  } as never;
  return candidate;
}

it('refuses a verified authority proof naming another policy revision than the terms (spec/backend/projects.md, "Owner revisions publish at once against the expected revision")', () => {
  expect(definitionProblem(activeProject("draft-2"), {})).toMatch(/repository proof does not bind the current policy revision/);
});

it('accepts a verified authority proof naming the terms policy revision (spec/backend/projects.md, "Owner revisions publish at once against the expected revision")', () => {
  expect(definitionProblem(activeProject("draft-1"), {})).toBeUndefined();
});
