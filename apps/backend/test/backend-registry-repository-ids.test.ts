import { expect, it } from "vitest";
import { registryProblem } from "../src/projects/owner/definition.ts";

function project(id: string, path: string, repositoryId: string, repositoryNodeId: string, appended?: Record<string, unknown>) {
  return {
    schemaVersion: "1",
    id,
    slug: id,
    name: `Project ${id}`,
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
    authority: { state: "unverified", reason: "missing-repository-proof", role: "project-steward", repositoryId, repositoryNodeId, proof: null },
    terms: {
      revision: "draft-1",
      effectiveAt: "2026-11-01T00:00:00.000Z",
      paymentTransfersIp: false,
      retroactive: false,
      receiptPolicy: { state: "pending-authority-activation", activatedAt: null, bindings: [] },
      copyright: { model: "unknown", claimedLegalHolder: null, notice: null, legalCapacity: null, governanceResolution: null },
      repositoryLicense: { state: "verified", spdx: "MIT", url: `https://github.com/${path}/blob/${"a".repeat(40)}/LICENSE`, commitSha: "a".repeat(40), fileSha256: "b".repeat(64) },
      inbound: { mode: "unknown", termsUrl: null, commitSha: null, fileSha256: null, version: null, acceptance: null },
      assignment: null,
      externalPrize: null,
    },
    repositories: [
      { id: path, displayName: path, githubUrl: `https://github.com/${path}`, description: "Research tooling repository.", integrationBranch: "main" },
      ...(appended === undefined ? [] : [appended]),
    ],
    skill: { id: `contribute-to-${id}`, publishAtRoot: false, sourcePath: "skills/project-contributor-template", publicPath: `/projects/${id}/skill.md` },
    reviewSkill: { id: `review-${id}-contributions`, sourcePath: "skills/project-reviewer-template" },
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
    funding: { mode: "direct-noncustodial", disclosure: "Funds go directly to the project wallet. Slop does not hold or recover funds.", recordsPath: `funding/${id}`, addresses: [] },
    modelPolicy: { mode: "open-declared", disclosureRequired: true },
    links: { repository: `https://github.com/${path}`, issues: `https://github.com/${path}/issues` },
  };
}

const appended = (path: string, githubId: string, nodeId: string) => ({
  id: path,
  displayName: path,
  githubUrl: `https://github.com/${path}`,
  description: "Research tooling repository.",
  integrationBranch: "main",
  githubId,
  nodeId,
  countsFrom: "2027-01-01T00:00:00.000Z",
});

it('refuses two projects listing one permanent repository id under different paths (spec/backend/projectRegistry.md, "Each permanent repository id and each path key belongs to at most one project")', () => {
  const first = project("alpha-demo", "owner/old-name", "3101", "R_3101");
  const renamed = project("beta-demo", "owner/new-name", "3101", "R_3101");
  const appendedDuplicate = project("beta-demo", "owner/beta", "4101", "R_4101", appended("owner/renamed", "3101", "R_9999"));
  const nodeDuplicate = project("beta-demo", "owner/beta", "4101", "R_4101", appended("owner/renamed", "9999", "R_3101"));
  const distinct = project("beta-demo", "owner/beta", "4101", "R_4101", appended("owner/extra", "9999", "R_9999"));
  expect(registryProblem([first, renamed], { previous: undefined })).toMatch(/duplicate repository github ids/);
  expect(registryProblem([first, appendedDuplicate], { previous: undefined })).toMatch(/duplicate repository github ids/);
  expect(registryProblem([first, nodeDuplicate], { previous: undefined })).toMatch(/duplicate repository node ids/);
  expect(registryProblem([first, distinct], { previous: undefined })).toBeUndefined();
  const unrelated = project("gamma-demo", "owner/gamma", "5101", "R_5101");
  expect(registryProblem([first, renamed, unrelated])).toBeUndefined();
  expect(registryProblem([first, renamed, unrelated], { previous: undefined })).toBeUndefined();
  const renamedRevision = { ...renamed, headline: "Renamed tooling, revised." };
  expect(registryProblem([first, renamedRevision], { previous: renamed })).toBeUndefined();
  expect(registryProblem([first, project("beta-demo", "owner/new-name", "3101", "R_3101", appended("owner/borrowed", "4101", "R_4101"))], { previous: renamed })).toBeUndefined();
  expect(registryProblem([first, project("gamma-demo", "owner/gamma", "5101", "R_5101", appended("owner/extra", "9999", "R_9999")), project("beta-demo", "owner/new-name", "3101", "R_3101", appended("owner/borrowed", "9999", "R_8888"))], { previous: renamed })).toMatch(/duplicate repository github ids/);
});
