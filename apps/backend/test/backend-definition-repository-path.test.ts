import { expect, it } from "vitest";
import { definitionProblem, historicalDefinitionProblem, registryProblem, transitionProblem } from "../src/projects/owner/definition.ts";

function projectWithAlias(alias: string | undefined, id = "escrow-demo") {
  const repository: Record<string, unknown> = {
    id: `owner/${id}`,
    displayName: `owner/${id}`,
    githubUrl: `https://github.com/owner/${id}`,
    description: "Research tooling repository.",
    integrationBranch: "main",
  };
  if (alias !== undefined) repository.aliases = [alias];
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
    authority: { state: "unverified", reason: "missing-repository-proof", role: "project-steward", repositoryId: "3101", repositoryNodeId: "R_3101", proof: null },
    terms: {
      revision: "draft-1",
      effectiveAt: "2026-11-01T00:00:00.000Z",
      paymentTransfersIp: false,
      retroactive: false,
      receiptPolicy: { state: "pending-authority-activation", activatedAt: null, bindings: [] },
      copyright: { model: "unknown", claimedLegalHolder: null, notice: null, legalCapacity: null, governanceResolution: null },
      repositoryLicense: { state: "verified", spdx: "MIT", url: `https://github.com/owner/${id}/blob/${"a".repeat(40)}/LICENSE`, commitSha: "a".repeat(40), fileSha256: "b".repeat(64) },
      inbound: { mode: "unknown", termsUrl: null, commitSha: null, fileSha256: null, version: null, acceptance: null },
      assignment: null,
      externalPrize: null,
    },
    repositories: [repository],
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
    links: { repository: `https://github.com/owner/${id}`, issues: `https://github.com/owner/${id}/issues` },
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

it('rejects the Solana native sentinel as a direct funding address (spec/backend/projects.md, "Creation and stored-application publication record a paused revision 1")', () => {
  const base = projectWithAlias(undefined);
  const route = (address: string) => ({ address, asset: "USDC", effectiveAt: "2026-11-01T00:00:00.000Z", network: "solana", replacedAt: null });
  const withRoute = (address: string) => ({ ...base, funding: { ...base.funding, addresses: [route(address)] } });
  expect(definitionProblem(withRoute("11111111111111111111111111111111"), {})).toMatch(/project\.funding\.addresses\[0\]\.address is invalid/);
  expect(definitionProblem(withRoute("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"), {})).toBeUndefined();
});

it('rejects the EVM router native sentinel as a direct funding address (spec/backend/projects.md, "Creation and stored-application publication record a paused revision 1")', () => {
  const base = projectWithAlias(undefined);
  const route = (network: string, address: string) => ({ address, asset: "USDC", effectiveAt: "2026-11-01T00:00:00.000Z", network, replacedAt: null });
  const withRoute = (network: string, address: string) => ({ ...base, funding: { ...base.funding, addresses: [route(network, address)] } });
  expect(definitionProblem(withRoute("base", "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee"), {})).toMatch(/project\.funding\.addresses\[0\]\.address is invalid/);
  expect(definitionProblem(withRoute("ethereum", "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee"), {})).toMatch(/project\.funding\.addresses\[0\]\.address is invalid/);
  expect(definitionProblem(withRoute("base", "0x1111111111111111111111111111111111111111"), {})).toBeUndefined();
});

it('allows a saved EVM router sentinel funding route to rotate to a valid successor (spec/backend/projects.md, "Owner revisions publish at once against the expected revision")', () => {
  const project = projectWithAlias(undefined);
  const rotationAt = "2026-12-01T00:00:00.000Z";
  const priorRoute = { address: "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee", asset: "USDC", network: "base", effectiveAt: "2026-11-01T00:00:00.000Z", replacedAt: null };
  const previous = { ...project, funding: { ...project.funding, addresses: [priorRoute] } };
  const next = {
    ...project,
    funding: {
      ...project.funding,
      addresses: [
        { ...priorRoute, replacedAt: rotationAt },
        { ...priorRoute, address: "0x1111111111111111111111111111111111111111", effectiveAt: rotationAt },
      ],
    },
  };
  expect(transitionProblem(previous, next, rotationAt, {})).toBeUndefined();
  expect(definitionProblem(next, {})).toBeUndefined();
  const closedOnly = { ...project, funding: { ...project.funding, addresses: [{ ...priorRoute, replacedAt: rotationAt }] } };
  expect(definitionProblem(closedOnly, {})).toMatch(/project\.funding\.addresses\[0\]\.address is invalid/);
  const futureRotationAt = "2099-01-01T00:00:00.000Z";
  const futureRotation = {
    ...project,
    funding: {
      ...project.funding,
      addresses: [
        { ...priorRoute, replacedAt: futureRotationAt },
        { ...priorRoute, address: "0x1111111111111111111111111111111111111111", effectiveAt: futureRotationAt },
      ],
    },
  };
  expect(definitionProblem(futureRotation, {})).toMatch(/project\.funding\.addresses\[0\]\.address is invalid/);
  expect(historicalDefinitionProblem(previous, {})).toBeUndefined();
  expect(definitionProblem(previous, {})).toMatch(/project\.funding\.addresses\[0\]\.address is invalid/);
});

it('allows a saved Solana sentinel funding route to rotate to a valid successor (spec/backend/projects.md, "Owner revisions publish at once against the expected revision")', () => {
  const project = projectWithAlias(undefined);
  const rotationAt = "2026-12-01T00:00:00.000Z";
  const priorRoute = { address: "1".repeat(32), asset: "USDC", network: "solana", effectiveAt: "2026-11-01T00:00:00.000Z", replacedAt: null };
  const previous = { ...project, funding: { ...project.funding, addresses: [priorRoute] } };
  const next = {
    ...project,
    funding: {
      ...project.funding,
      addresses: [
        { ...priorRoute, replacedAt: rotationAt },
        { ...priorRoute, address: "1".repeat(31) + "2", effectiveAt: rotationAt },
      ],
    },
  };
  expect(transitionProblem(previous, next, rotationAt, {})).toBeUndefined();
  expect(definitionProblem(next, {})).toBeUndefined();
  const secondRotationAt = "2026-12-10T00:00:00.000Z";
  const twiceRotated = {
    ...project,
    funding: {
      ...project.funding,
      addresses: [
        { ...priorRoute, replacedAt: rotationAt },
        { ...priorRoute, address: "1".repeat(31) + "2", effectiveAt: rotationAt, replacedAt: secondRotationAt },
        { ...priorRoute, address: "1".repeat(31) + "3", effectiveAt: secondRotationAt },
      ],
    },
  };
  expect(definitionProblem(twiceRotated, {})).toBeUndefined();
  const successorClosedOnly = {
    ...project,
    funding: {
      ...project.funding,
      addresses: [
        { ...priorRoute, replacedAt: rotationAt },
        { ...priorRoute, address: "1".repeat(31) + "2", effectiveAt: rotationAt, replacedAt: secondRotationAt },
      ],
    },
  };
  expect(definitionProblem(successorClosedOnly, {})).toMatch(/project\.funding\.addresses\[0\]\.address is invalid/);
  const closedOnly = { ...project, funding: { ...project.funding, addresses: [{ ...priorRoute, replacedAt: rotationAt }] } };
  expect(definitionProblem(closedOnly, {})).toMatch(/project\.funding\.addresses\[0\]\.address is invalid/);
  const futureRotationAt = "2099-01-01T00:00:00.000Z";
  const futureRotation = {
    ...project,
    funding: {
      ...project.funding,
      addresses: [
        { ...priorRoute, replacedAt: futureRotationAt },
        { ...priorRoute, address: "1".repeat(31) + "2", effectiveAt: futureRotationAt },
      ],
    },
  };
  expect(definitionProblem(futureRotation, {})).toMatch(/project\.funding\.addresses\[0\]\.address is invalid/);
  const respelled = {
    ...project,
    funding: {
      ...project.funding,
      addresses: [
        { ...priorRoute, replacedAt: rotationAt },
        { ...priorRoute, address: "1".repeat(31) + "2", effectiveAt: "2026-12-01T00:00:00Z" },
      ],
    },
  };
  expect(definitionProblem(respelled, {})).toMatch(/project\.funding\.addresses\[1\]\.effectiveAt is invalid/);
  expect(historicalDefinitionProblem(previous, {})).toBeUndefined();
  expect(definitionProblem(previous, {})).toMatch(/project\.funding\.addresses\[0\]\.address is invalid/);
});

it('judges a sentinel rotation at the supplied as-of time, not the wall clock (spec/backend/projects.md, "Owner revisions publish at once against the expected revision")', () => {
  const project = projectWithAlias(undefined);
  const rotationAt = "2099-01-01T00:00:00.000Z";
  const priorRoute = { address: "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee", asset: "USDC", network: "base", effectiveAt: "2026-11-01T00:00:00.000Z", replacedAt: rotationAt };
  const rotated = {
    ...project,
    funding: {
      ...project.funding,
      addresses: [priorRoute, { ...priorRoute, address: "0x1111111111111111111111111111111111111111", effectiveAt: rotationAt, replacedAt: null }],
    },
  };
  expect(definitionProblem(rotated, {}, "2099-06-01T00:00:00.000Z")).toBeUndefined();
  expect(definitionProblem(rotated, {}, "2026-12-01T00:00:00.000Z")).toMatch(/project\.funding\.addresses\[0\]\.address is invalid/);
  expect(definitionProblem(rotated, {})).toMatch(/project\.funding\.addresses\[0\]\.address is invalid/);
  const pastRotationAt = "2026-12-01T00:00:00.000Z";
  const pastRotated = {
    ...project,
    funding: {
      ...project.funding,
      addresses: [
        { ...priorRoute, replacedAt: pastRotationAt },
        { ...priorRoute, address: "0x1111111111111111111111111111111111111111", effectiveAt: pastRotationAt, replacedAt: "2026-12-10T00:00:00.000Z" },
      ],
    },
  };
  expect(definitionProblem(pastRotated, {}, "2026-12-05T00:00:00.000Z")).toBeUndefined();
  expect(definitionProblem(pastRotated, {}, "2027-01-01T00:00:00.000Z")).toMatch(/project\.funding\.addresses\[0\]\.address is invalid/);
  const duplicateSuccessor = {
    ...project,
    funding: {
      ...project.funding,
      addresses: [
        { ...priorRoute, replacedAt: pastRotationAt },
        { ...priorRoute, address: "0x1111111111111111111111111111111111111111", effectiveAt: pastRotationAt, replacedAt: null },
        { ...priorRoute, address: "0x2222222222222222222222222222222222222222", effectiveAt: pastRotationAt, replacedAt: null },
      ],
    },
  };
  expect(definitionProblem(duplicateSuccessor, {}, "2026-12-05T00:00:00.000Z")).toMatch(/overlapping active routes/);
});

it('accepts a new project alongside a saved project with a legacy funding route (spec/backend/projectRegistry.md, "A new or appended repository must be unlisted and unrestricted by id and path")', () => {
  const original = projectWithAlias(undefined);
  const listed = {
    ...original,
    funding: { ...original.funding, addresses: [{
      address: "1".repeat(32), asset: "USDC", effectiveAt: "2026-11-01T00:00:00.000Z",
      network: "solana", replacedAt: null,
    }] },
  };
  const incoming = projectWithAlias(undefined, "unrelated-demo");
  expect(definitionProblem(incoming, {})).toBeUndefined();
  expect(historicalDefinitionProblem(listed, {})).toBeUndefined();
  expect(registryProblem([original, incoming])).toBeUndefined();
  expect(registryProblem([listed, incoming])).toBeUndefined();
  const sentinelIncoming = { ...incoming, funding: { ...incoming.funding, addresses: listed.funding.addresses } };
  expect(registryProblem([original, sentinelIncoming])).toMatch(/project\.funding\.addresses\[0\]\.address is invalid/);
  expect(registryProblem([listed, original])).toMatch(/duplicate ids/);
  expect(registryProblem([incoming, listed])).toMatch(/project\.funding\.addresses\[0\]\.address is invalid/);
  expect(registryProblem([incoming, listed], undefined, "legacy")).toBeUndefined();
  expect(registryProblem([listed, incoming], undefined, "legacy")).toBeUndefined();
});

it('allows one repair at a time when two legacy routes were saved (spec/backend/projects.md, "Owner revisions publish at once against the expected revision")', () => {
  const project = projectWithAlias(undefined);
  const effectiveAt = "2026-11-01T00:00:00.000Z";
  const rotationAt = "2026-12-01T00:00:00.000Z";
  const sol = { network: "solana", asset: "USDC", address: "1".repeat(32), effectiveAt, replacedAt: null };
  const evm = { ...sol, network: "base", address: "0x" + "e".repeat(40) };
  const withRoutes = (addresses: unknown[]) => ({ ...project, funding: { ...project.funding, addresses } });
  const previous = withRoutes([sol, evm]);
  const solFirst = withRoutes([
    { ...sol, replacedAt: rotationAt }, evm,
    { ...sol, address: "1".repeat(31) + "2", effectiveAt: rotationAt },
  ]);
  const evmFirst = withRoutes([
    sol, { ...evm, replacedAt: rotationAt },
    { ...evm, address: "0x" + "1".repeat(40), effectiveAt: rotationAt },
  ]);
  expect(historicalDefinitionProblem(previous, {})).toBeUndefined();
  expect([
    transitionProblem(previous, solFirst, rotationAt, {}),
    transitionProblem(previous, evmFirst, rotationAt, {}),
  ]).toEqual([undefined, undefined]);
  expect(definitionProblem(solFirst, {}, undefined, previous)).toBeUndefined();
  expect(definitionProblem(evmFirst, {}, undefined, previous)).toBeUndefined();
  const incoming = projectWithAlias(undefined, "unrelated-demo");
  expect(registryProblem([incoming, solFirst], previous)).toBeUndefined();
  expect(definitionProblem(solFirst, {})).toMatch(/project\.funding\.addresses\[1\]\.address is invalid/);
  expect(registryProblem([incoming, solFirst])).toMatch(/project\.funding\.addresses\[1\]\.address is invalid/);
  expect(definitionProblem(previous, {}, undefined, previous)).toMatch(/project\.funding\.addresses\[0\]\.address is invalid/);
  expect(transitionProblem(previous, previous, rotationAt, {})).toMatch(/project\.funding\.addresses\[0\]\.address is invalid/);
  expect(definitionProblem(previous, {}, undefined, previous, true)).toBeUndefined();
  expect(transitionProblem(previous, previous, rotationAt, {}, true)).toBeUndefined();
  expect(registryProblem([incoming, previous], previous, "unchanged-saved")).toBeUndefined();
  // The exemption is per saved route: a second sentinel that was never saved
  // (or was tampered with, below) does not ride along with the repair, and the
  // remaining saved sentinel can then rotate in the next transition.
  const solOnlyPrevious = withRoutes([sol]);
  expect(definitionProblem(solFirst, {}, undefined, solOnlyPrevious)).toMatch(/project\.funding\.addresses\[1\]\.address is invalid/);
  const evmSecond = withRoutes([
    { ...sol, replacedAt: rotationAt },
    { ...evm, replacedAt: "2026-12-10T00:00:00.000Z" },
    { ...sol, address: "1".repeat(31) + "2", effectiveAt: rotationAt },
    { ...evm, address: "0x" + "1".repeat(40), effectiveAt: "2026-12-10T00:00:00.000Z" },
  ]);
  expect(transitionProblem(solFirst, evmSecond, "2026-12-10T00:00:00.000Z", {})).toBeUndefined();
  expect(definitionProblem(evmSecond, {})).toBeUndefined();
  const tampered = withRoutes([
    { ...sol, replacedAt: rotationAt },
    { ...evm, effectiveAt: "2026-11-02T00:00:00.000Z" },
    { ...sol, address: "1".repeat(31) + "2", effectiveAt: rotationAt },
  ]);
  expect(definitionProblem(tampered, {}, undefined, previous)).toMatch(/project\.funding\.addresses\[1\]\.address is invalid/);
  expect(definitionProblem(tampered, {}, undefined, previous, true)).toMatch(/project\.funding\.addresses\[1\]\.address is invalid/);
});
