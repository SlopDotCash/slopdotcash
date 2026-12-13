import { expect, it } from "vitest";
import { definitionProblem, historicalDefinitionProblem } from "../src/projects/owner/definition.ts";

function projectWithAlias(alias: string | undefined) {
  const repository: Record<string, unknown> = {
    id: "owner/escrow-demo",
    displayName: "owner/escrow-demo",
    githubUrl: "https://github.com/owner/escrow-demo",
    description: "Research tooling repository.",
    integrationBranch: "main",
  };
  if (alias !== undefined) repository.aliases = [alias];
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
  };
}

it('accepts a manifest with no repository alias (spec/backend/projects.md, "Creation and stored-application publication record a paused revision 1")', () => {
  expect(definitionProblem(projectWithAlias(undefined), {})).toBeUndefined();
});

it('accepts a manifest with a plain repository alias (spec/backend/projects.md, "Creation and stored-application publication record a paused revision 1")', () => {
  expect(definitionProblem(projectWithAlias("owner/renamed-demo"), {})).toBeUndefined();
});

it('rejects a repository alias that traverses with a dot segment (spec/backend/projects.md, "Creation and stored-application publication record a paused revision 1")', () => {
  for (const alias of ["../tool", "./tool", "owner/..", "owner/."]) {
    expect(definitionProblem(projectWithAlias(alias), {})).toMatch(/invalid/);
  }
});

it('rejects all_prs closureScope when automaticClosure is not true (spec/backend/closureConsent.md, "The new form starts unchecked and an existing form reflects only its exact saved setting")', () => {
  expect(definitionProblem({ ...projectWithAlias(undefined), slopbot: { automaticClosure: false, closureScope: "all_prs" } }, {})).toMatch(/requires automaticClosure/);
  expect(definitionProblem({ ...projectWithAlias(undefined), slopbot: { closureScope: "all_prs" } }, {})).toMatch(/requires automaticClosure/);
  expect(definitionProblem({ ...projectWithAlias(undefined), slopbot: { automaticClosure: true, closureScope: "all_prs" } }, {})).toBeUndefined();
  expect(definitionProblem({ ...projectWithAlias(undefined), slopbot: { automaticClosure: false, closureScope: "slop_only" } }, {})).toBeUndefined();
});

it('rejects an empty-string field in project.security (spec/backend/projects.md, "Creation and stored-application publication record a paused revision 1")', () => {
  expect(definitionProblem({ ...projectWithAlias(undefined), security: { "": true } }, {})).toMatch(/project\.security has unexpected or missing fields/);
});

it('rejects the EVM router native sentinel as a token reward asset (spec/backend/projects.md, "Creation and stored-application publication record a paused revision 1")', () => {
  const sentinel = { network: "ethereum", kind: "token", address: "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee", symbol: "FAKE", decimals: 6, chainId: "1", cluster: null, verifiedAt: "2026-11-01T00:00:00.000Z" };
  const project = projectWithAlias(undefined);
  const reward = { ...project.reward, currency: "FAKE", monthlyCapDisplay: "1,000 FAKE" };
  expect(definitionProblem({ ...project, reward, rewardAsset: sentinel }, {})).toMatch(/project\.rewardAsset names the network native coin as a token/);
  expect(definitionProblem({ ...project, reward, rewardAsset: { ...sentinel, address: "0x1111111111111111111111111111111111111111" } }, {})).toBeUndefined();
});

it('rejects NUL-joined field names in project.rewardAsset and project.repositories (spec/backend/projects.md, "Creation and stored-application publication record a paused revision 1")', () => {
  expect(definitionProblem({
    ...projectWithAlias(undefined),
    rewardAsset: { "address\0chainId\0cluster\0decimals\0kind\0network\0symbol\0verifiedAt": "x" },
  }, {})).toMatch(/project\.rewardAsset has unexpected or missing fields/);
  expect(definitionProblem({
    ...projectWithAlias(undefined),
    repositories: [{ "description\0displayName\0githubUrl\0id\0integrationBranch": "x" }],
  }, {})).toMatch(/project\.repositories\[0\] has unexpected or missing fields/);
});

it('rejects a project link whose host has an empty label, not only the website (spec/backend/projects.md, "Owner revisions publish at once against the expected revision")', () => {
  const base = projectWithAlias(undefined);
  const links = { repository: "https://github.com/owner/escrow-demo", issues: "https://github.com/owner/escrow-demo/issues" };
  expect(definitionProblem({ ...base, links: { ...links, repository: "https://.example.com/owner/escrow-demo" } }, {})).toMatch(/project\.links\.repository is not an allowed HTTPS URL/);
  expect(definitionProblem({ ...base, links: { ...links, issues: "https://example..com/issues" } }, {})).toMatch(/project\.links\.issues is not an allowed HTTPS URL/);
  expect(definitionProblem({ ...base, links: { ...links, docs: "https://docs..example.com/guide" } }, {})).toMatch(/project\.links\.docs is not an allowed HTTPS URL/);
  expect(definitionProblem({ ...base, links: { ...links, docs: "https://docs.example.com/guide", website: "https://example.com./" } }, {})).toBeUndefined();
});

it('refuses an empty host label in the steward website too (spec/backend/projects.md, "Owner revisions publish at once against the expected revision")', () => {
  const p = projectWithAlias(undefined);
  const withWebsite = (website: string) => ({ ...p, steward: { ...p.steward, website } });
  expect(definitionProblem(withWebsite("https://example.org/"), {})).toBeUndefined();
  expect(definitionProblem(withWebsite("https://example.org./"), {})).toBeUndefined();
  expect(definitionProblem(withWebsite("https://.example.org/"), {})).toMatch(/project\.steward\.website is not an allowed HTTPS URL/);
  expect(definitionProblem(withWebsite("https://example..org/"), {})).toMatch(/project\.steward\.website is not an allowed HTTPS URL/);
});

it('rejects a second repository whose id repeats the first repository alias, and accepts a distinct second repository (spec/backend/projects.md, "Creation and stored-application publication record a paused revision 1")', () => {
  const second = (id: string) => ({
    id,
    displayName: id,
    githubUrl: `https://github.com/${id}`,
    description: "Second research tooling repository.",
    integrationBranch: "main",
  });
  const aliased = projectWithAlias("owner/renamed-demo");
  expect(definitionProblem({ ...aliased, repositories: [...aliased.repositories, second("owner/renamed-demo")] }, {})).toMatch(/project\.repositories contains duplicates/);
  expect(definitionProblem({ ...aliased, repositories: [...aliased.repositories, second("Owner/Renamed-Demo")] }, {})).toMatch(/project\.repositories contains duplicates/);
  expect(definitionProblem({ ...aliased, repositories: [...aliased.repositories, second("owner/other-demo")] }, {})).toBeUndefined();
  expect(definitionProblem(projectWithAlias("owner/escrow-demo"), {})).toMatch(/contains duplicate repository identities/);
  const repeatedAlias = projectWithAlias("owner/renamed-demo");
  repeatedAlias.repositories[0].aliases = ["owner/renamed-demo", "Owner/Renamed-Demo"];
  expect(definitionProblem(repeatedAlias, {})).toMatch(/contains duplicate repository identities/);
});

it('a stored definition whose second repository id repeats the first alias still reads historically, and is refused fresh (spec/backend/projects.md, "Creation and stored-application publication record a paused revision 1")', () => {
  const second = {
    id: "owner/renamed-demo",
    displayName: "owner/renamed-demo",
    githubUrl: "https://github.com/owner/renamed-demo",
    description: "Second research tooling repository.",
    integrationBranch: "main",
  };
  const aliased = projectWithAlias("owner/renamed-demo");
  const stored = { ...aliased, repositories: [...aliased.repositories, second] };
  expect(historicalDefinitionProblem(stored, {})).toBeUndefined();
  expect(definitionProblem(stored, {})).toMatch(/project\.repositories contains duplicates/);
  const duplicateIds = { ...aliased, repositories: [...aliased.repositories, { ...second, id: "Owner/Escrow-Demo", githubUrl: "https://github.com/Owner/Escrow-Demo" }] };
  expect(historicalDefinitionProblem(duplicateIds, {})).toMatch(/project\.repositories contains duplicates/);
});
