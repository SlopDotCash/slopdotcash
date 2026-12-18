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

it('reads a project where the project links are shaped allowed https urls under shaped names still still still holds (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ links: { repository: "https://github.com/demo/demo", issues: "https://github.com/demo/demo/issues", x: "https://x.com/demo" } }))).toBeDefined();
  expect(projectOf(projectOfFields({ links: { repository: "https://github.com/demo/demo", website: "https://example.com" } }))).toBeDefined();
  expect(projectOf(projectOfFields({ links: { repository: "https://github.com/demo/demo", website: "https://exam-ple.com" } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it('refuses a project where the project links are shaped allowed https urls under shaped names still still still holds does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ links: { repository: "https://github.com/demo/demo", Issues: "https://github.com/demo/demo/issues" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ links: { repository: "https://github.com/demo/demo", "bad name": "https://example.com" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ links: { repository: "https://github.com/demo/demo", ["a".repeat(41)]: "https://example.com" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ links: { repository: "https://github.com/demo/demo", website: "http://example.com" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ links: { repository: "http://github.com/demo/demo" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ links: { repository: "https://github.com/demo/demo", x: "https://example.com/demo" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ links: { repository: "https://github.com/demo/demo", x: "https://x.com/demo?ref=1" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ links: { repository: "https://github.com/demo/demo", x: "https://x.com/demo/extra" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ links: { issues: "https://github.com/demo/demo/issues" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ links: { repository: "https://github.com/demo/demo", website: "https://example..com" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ links: { repository: "https://github.com/demo/demo", website: "https://example.com/a b" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ links: { repository: "https://github.com/demo/demo", website: "https://example.com\\@evil.com" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ links: { repository: "https://github.com/demo/demo\n" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ links: { repository: "https://github.com/demo/demo", website: "https://example.com/a\tb" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ links: { repository: "https://github.com/demo/demo", website: "https://exam_ple.com" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ links: { repository: "https://github.com/demo/demo", website: "https://example.com./" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ links: { repository: "https://github.com/demo/demo", website: "https://localhost" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ links: { repository: "https://github.com/demo/demo", website: "https://127.0.0.1" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ links: { repository: "https://github.com/demo/demo", website: "https://[::1]" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ links: { repository: "https://github.com/demo/demo", website: "https://example.local" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ links: { repository: "https://github.com/demo/demo", website: "https://intranet" } }))).toBeUndefined();
});
