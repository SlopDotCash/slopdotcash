import { expect, it } from "vitest";
import { projectOf } from "../../src/screens/projects/project.schema.ts";

const projectOfFields = (fields: Record<string, unknown> = {}) => ({
  id: "demo",
  slug: "demo",
  name: "Demo",
  description: "Demo project",
  status: "active",
  listingTier: "community",
  steward: { displayName: "Demo Labs", github: { profileUrl: "https://github.com/demo" } },
  links: { repository: "https://github.com/demo/demo" },
  repositories: [{ id: "demo/demo" }],
  reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base" },
  ...fields,
});

it('reads a project where the project authority state matches its proof and reason still still still still still (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ authority: { state: "verified", reason: null, proof: { commitSha: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", fileSha256: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", policyRevision: "rev-1", url: "https://github.com/demo/demo/blob/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/.github/slop-project.json", verifiedAt: "2026-12-01T00:00:00.000Z" } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ authority: { state: "verified", reason: null, proof: { commitSha: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", fileSha256: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", policyRevision: "rev-1", url: "https://GITHUB.COM/demo/demo/blob/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/.github/slop-project.json", verifiedAt: "2026-12-01T00:00:00.000Z" } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ authority: { state: "verified", reason: null, proof: { commitSha: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", fileSha256: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", policyRevision: "rev-1", url: "https://github.com:443/demo/demo/blob/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/.github/slop-project.json", verifiedAt: "2026-12-01T00:00:00.000Z" } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ authority: { state: "unverified", reason: "missing-repository-proof", proof: null } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it('refuses a project where the project authority state matches its proof and reason still still still still still does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ authority: { state: "verified", reason: null, proof: null } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ authority: { state: "unverified", reason: "missing-repository-proof", proof: { commitSha: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", fileSha256: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", policyRevision: "rev-1", url: "https://github.com/demo/demo/blob/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/.github/slop-project.json", verifiedAt: "2026-12-01T00:00:00.000Z" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ authority: { state: "unverified", reason: null, proof: null } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ authority: { state: "verified", reason: "missing-repository-proof", proof: { commitSha: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", fileSha256: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", policyRevision: "rev-1", url: "https://github.com/demo/demo/blob/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/.github/slop-project.json", verifiedAt: "2026-12-01T00:00:00.000Z" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ authority: { state: "pending", reason: "missing-repository-proof", proof: null } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ authority: { state: "verified", reason: null, proof: { commitSha: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", fileSha256: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", policyRevision: "rev-1", url: "https://github.com/other/other/blob/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/.github/slop-project.json", verifiedAt: "2026-12-01T00:00:00.000Z" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ authority: { state: "verified", reason: null, proof: { commitSha: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", fileSha256: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", policyRevision: "rev-1", url: "https://github.com/demo/demo/blob/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/../.github/slop-project.json", verifiedAt: "2026-12-01T00:00:00.000Z" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ authority: { state: "verified", reason: null, proof: { commitSha: "abc", fileSha256: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", policyRevision: "rev-1", url: "https://github.com/demo/demo/blob/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/.github/slop-project.json", verifiedAt: "2026-12-01T00:00:00.000Z" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ authority: { state: "verified", reason: null, proof: { commitSha: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", fileSha256: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", policyRevision: "rev-1", url: "https://github.com/demo/demo/blob/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/.github/slop-project.json?plain=1", verifiedAt: "2026-12-01T00:00:00.000Z" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ authority: { state: "verified", reason: null, proof: { commitSha: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", fileSha256: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", policyRevision: "rev-1", url: "https://git\thub.com/demo/demo/blob/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/.github/slop-project.json", verifiedAt: "2026-12-01T00:00:00.000Z" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ authority: { state: "verified", reason: null, proof: { commitSha: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", fileSha256: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", policyRevision: "rev-1", url: "https://github.com\\demo\\demo\\blob\\aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\\.github\\slop-project.json", verifiedAt: "2026-12-01T00:00:00.000Z" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ authority: { state: "verified", reason: null, proof: { commitSha: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", fileSha256: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", policyRevision: "rev-1", url: "https://@github.com/demo/demo/blob/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/.github/slop-project.json", verifiedAt: "2026-12-01T00:00:00.000Z" } } }))).toBeUndefined();
});
