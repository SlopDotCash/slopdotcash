import { expect, it } from "vitest";
import { definitionProblem } from "../src/projects/owner/definition.ts";

function projectWithFounder(githubId: string) {
  const repository: Record<string, unknown> = {
    id: "owner/escrow-demo",
    displayName: "owner/escrow-demo",
    githubUrl: "https://github.com/owner/escrow-demo",
    description: "Research tooling repository.",
    integrationBranch: "main",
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
    repositories: [repository],
    skill: { id: "contribute-to-escrow-demo", publishAtRoot: false, sourcePath: "skills/project-contributor-template", publicPath: "/projects/escrow-demo/skill.md" },
    reviewSkill: { id: "review-escrow-demo-contributions", sourcePath: "skills/project-reviewer-template" },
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
    reward: { kind: "external-prize-share", currency: null, chain: null, rewardStartAt: "2026-11-01T00:00:00.000Z", cycle: "calendar-month-utc", monthlyCapMinor: "0", monthlyCapDisplay: "$0 platform pool", committedMinor: "0", paymentMode: "disabled", feeBasisPoints: 1000, unusedFunds: "not-applicable", fundingState: "external-opportunity", externalOpportunity: { name: "Demo prize", advertisedAmountDisplay: "$10,000", url: "https://example.org/prize", deadlineAt: "2027-01-01T00:00:00.000Z", founderPledge: { githubId, basisPoints: 2500 } } },
    funding: { mode: "direct-noncustodial", disclosure: "Funds go directly to the project wallet. Slop does not hold or recover funds.", recordsPath: "funding/escrow-demo", addresses: [] },
    modelPolicy: { mode: "open-declared", disclosureRequired: true },
    links: { repository: "https://github.com/owner/escrow-demo", issues: "https://github.com/owner/escrow-demo/issues" },
  };
}

it('accepts a founder pledge naming a safe integer GitHub id (spec/backend/projects.md, "Creation and stored-application publication record a paused revision 1")', () => {
  expect(definitionProblem(projectWithFounder("12345"), {})).toBeUndefined();
});

it('refuses a founder pledge github id past the safe integer range (spec/backend/projects.md, "Creation and stored-application publication record a paused revision 1")', () => {
  for (const githubId of ["9007199254740992", "9007199254740993", "123456789012345678901234567890"]) {
    expect(definitionProblem(projectWithFounder(githubId), {})).toMatch(/founderPledge\.githubId must be a safe integer GitHub id/);
  }
});
