import { expect, it } from "vitest";
import { definitionProblem } from "../src/projects/owner/definition.ts";

function projectWithImage(image: string | undefined) {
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
    ...(image === undefined ? {} : { image }),
  };
}


const dataUrl = (type: string, bytes: number[]) => `data:image/${type};base64,${Buffer.from(bytes).toString("base64")}`;
const ascii = (text: string) => [...Buffer.from(text)];

it("rejects a WebP header with no image chunk or a wrong RIFF size", () => {
  const truncated = dataUrl("webp", [...ascii("RIFF"), 0, 0, 0, 0, ...ascii("WEBP")]);
  const badSize = dataUrl("webp", [...ascii("RIFF"), 255, 255, 255, 255, ...ascii("WEBPVP8 "), 4, 0, 0, 0, 1, 2, 3, 4]);
  expect(definitionProblem(projectWithImage(truncated), {})).toContain("Project image");
  expect(definitionProblem(projectWithImage(badSize), {})).toContain("Project image");
});

it("rejects a JPEG with no frame or scan segment", () => {
  const truncated = dataUrl("jpeg", [0xff, 0xd8, 0xff, 0xd9]);
  expect(definitionProblem(projectWithImage(truncated), {})).toContain("Project image");
});

it("accepts structurally complete WebP and JPEG images", () => {
  const webp = dataUrl("webp", [...ascii("RIFF"), 18, 0, 0, 0, ...ascii("WEBPVP8L"), 5, 0, 0, 0, 0x2f, 0, 0, 0, 0, 0]);
  const jpeg = dataUrl("jpeg", [
    0xff, 0xd8,
    0xff, 0xc0, 0, 11, 8, 0, 1, 0, 1, 1, 1, 0x11, 0,
    0xff, 0xda, 0, 8, 1, 1, 0, 0, 63, 0,
    0x00, 0xff, 0x00, 0xff, 0xd9,
  ]);
  expect(definitionProblem(projectWithImage(webp), {})).toBeUndefined();
  expect(definitionProblem(projectWithImage(jpeg), {})).toBeUndefined();
});
