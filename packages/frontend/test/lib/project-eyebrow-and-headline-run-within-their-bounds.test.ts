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

it('reads a project where a project eyebrow and headline run within their bounds (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ eyebrow: "Demo", headline: "A demo project" }))).toBeDefined();
  expect(projectOf(projectOfFields({ eyebrow: "D".repeat(80), headline: "D".repeat(120) }))).toBeDefined();
  expect(projectOf(projectOfFields({ eyebrow: "Dem", headline: "12345678" }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it('refuses a project where a project eyebrow and headline run within their bounds does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ eyebrow: "De" }))).toBeUndefined();
  expect(projectOf(projectOfFields({ eyebrow: "D".repeat(81) }))).toBeUndefined();
  expect(projectOf(projectOfFields({ headline: "short" }))).toBeUndefined();
  expect(projectOf(projectOfFields({ headline: "D".repeat(121) }))).toBeUndefined();
  expect(projectOf(projectOfFields({ eyebrow: "" }))).toBeUndefined();
});
