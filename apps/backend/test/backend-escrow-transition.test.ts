import { expect, it } from "vitest";
import { transitionProblem } from "../src/projects/owner/definition.ts";

const baseDeployment = {
  network: "ethereum",
  vault: "0x0000000000000000000000000000000000000001",
};

function projectWith(deployments: ReadonlyArray<Record<string, unknown>>) {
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
    reward: { kind: "monthly-pool", currency: "USDC", chain: "ethereum", rewardStartAt: "2026-11-01T00:00:00.000Z", cycle: "calendar-month-utc", monthlyCapMinor: "1000000000", monthlyCapDisplay: "$1,000", committedMinor: "0", paymentMode: "disabled", feeBasisPoints: 200, unusedFunds: "rollover-without-cap-increase", fundingState: "pledged" },
    funding: { mode: "direct-noncustodial", disclosure: "Funds go directly to the project wallet. Slop does not hold or recover funds.", recordsPath: "funding/escrow-demo", addresses: [] },
    modelPolicy: { mode: "open-declared", disclosureRequired: true },
    links: { repository: "https://github.com/owner/escrow-demo", issues: "https://github.com/owner/escrow-demo/issues" },
    escrow: {
      schemaVersion: "1",
      effectiveCycle: "2026-11",
      chain: "ethereum",
      feeBasisPoints: 200,
      withdrawalFeeBasisPoints: 200,
      feeMode: "deduct-from-gross",
      deployments,
    },
  };
}

it('Rejects added non-offchain fields on historical escrow deployments while allowing off-chain fields (spec/backend/projects.md, "Owner revisions publish at once against the expected revision")', () => {
  const previous = projectWith([baseDeployment]);
  const addedField = projectWith([
    {
      ...baseDeployment,
      feeRecipient: "0x000000000000000000000000000000000000dead",
      owner: "0x000000000000000000000000000000000000beef",
    },
  ]);
  const offChainOnly = projectWith([
    {
      ...baseDeployment,
      maxNativeCostWei: "1000000000000000",
    },
  ]);
  expect(transitionProblem(previous, addedField, "2026-11-15T00:00:00.000Z", { escrow: addedField.escrow })).toBe("Historical escrow deployments are immutable");
  expect(transitionProblem(previous, offChainOnly, "2026-11-15T00:00:00.000Z", { escrow: offChainOnly.escrow })).toBeUndefined();
});

it(`Leaves prize vaults out of escrow deployment matching, upgrade history checks, and unfunded chain checks (spec/settlement/prizeSigner.md, "A prize vault is never a project's monthly vault"; spec/backend/projects.md, "Owner revisions publish at once against the expected revision")`, () => {
  const prizeDeployment = {
    network: "ethereum",
    vault: "0x00000000000000000000000000000000000000aa",
    kind: "prize",
    prizeId: `0x${"11".repeat(32)}`,
  };
  const previous = projectWith([prizeDeployment, baseDeployment]);
  const nextHeadline = {
    ...projectWith([prizeDeployment, baseDeployment]),
    headline: "Updated headline for a project with a prize vault.",
  };
  const mutatedPrize = projectWith([{ ...prizeDeployment, prizeId: `0x${"22".repeat(32)}` }, baseDeployment]);
  const mutatedEscrow = projectWith([prizeDeployment, { ...baseDeployment, vault: "0x00000000000000000000000000000000000000bb" }]);
  const prizeOnly = projectWith([prizeDeployment]);
  const newEscrowWithHistory = projectWith([prizeDeployment, { ...baseDeployment, evmUpgrade: { history: [] } }]);
  const movedChain = {
    ...projectWith([prizeDeployment]),
    reward: { ...prizeOnly.reward, chain: "base" },
    escrow: { ...prizeOnly.escrow, chain: "base" },
  };
  expect(transitionProblem(previous, nextHeadline, "2026-11-15T00:00:00.000Z", { escrow: nextHeadline.escrow })).toBeUndefined();
  expect(transitionProblem(previous, mutatedPrize, "2026-11-15T00:00:00.000Z", { escrow: mutatedPrize.escrow })).toBe("Historical escrow deployments are immutable");
  expect(transitionProblem(previous, mutatedEscrow, "2026-11-15T00:00:00.000Z", { escrow: mutatedEscrow.escrow })).toBe("Historical escrow deployments are immutable");
  expect(transitionProblem(prizeOnly, newEscrowWithHistory, "2026-11-15T00:00:00.000Z", { escrow: newEscrowWithHistory.escrow })).toBe("A new escrow deployment cannot carry reviewed EVM upgrade history");
  expect(transitionProblem(prizeOnly, movedChain, "2026-11-15T00:00:00.000Z", { escrow: movedChain.escrow })).toBeUndefined();
});

it('Compares reviewed EVM upgrade history by canonical key order (spec/backend/projects.md, "Owner revisions publish at once against the expected revision")', () => {
  const entry = {
    authority: "0x00000000000000000000000000000000000000a1",
    vaultImplementation: "0x00000000000000000000000000000000000000a2",
    vaultImplementationCodeSha256: "c".repeat(64),
    factoryImplementation: "0x00000000000000000000000000000000000000a3",
    factoryImplementationCodeSha256: "d".repeat(64),
    reviewedAt: "2026-11-01T00:00:00.000Z",
  };
  const upgrade = {
    authority: "0x00000000000000000000000000000000000000b1",
    vaultImplementation: "0x00000000000000000000000000000000000000b2",
    vaultImplementationCodeSha256: "e".repeat(64),
    factoryImplementation: "0x00000000000000000000000000000000000000b3",
    factoryImplementationCodeSha256: "f".repeat(64),
    history: [entry],
  };
  const previous = projectWith([{ ...baseDeployment, evmUpgrade: upgrade }]);
  const reordered = projectWith([{ ...baseDeployment, evmUpgrade: { ...upgrade, history: [Object.fromEntries(Object.entries(entry).reverse())] } }]);
  const mutated = projectWith([{ ...baseDeployment, evmUpgrade: { ...upgrade, history: [{ ...entry, reviewedAt: "2026-11-02T00:00:00.000Z" }] } }]);
  expect(transitionProblem(previous, reordered, "2026-11-15T00:00:00.000Z", { escrow: reordered.escrow })).toBeUndefined();
  expect(transitionProblem(previous, mutated, "2026-11-15T00:00:00.000Z", { escrow: mutated.escrow })).toBe("Reviewed EVM upgrade history must append the outgoing implementation");
});
