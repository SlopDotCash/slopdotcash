import { expect, it } from "vitest";
import { projectOf } from "../../src/screens/projects/project.schema.ts";

const projectOfFields = (fields: Record<string, unknown> = {}) => ({
  id: "demo",
  slug: "demo",
  name: "Demo",
  description: "Demo project for testing purposes",
  status: "active",
  listingTier: "community",
  steward: { displayName: "Demo Labs", github: { profileUrl: "https://github.com/demo" } },
  links: { repository: "https://github.com/demo/demo" },
  repositories: [{ id: "demo/demo" }],
  reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base" },
  ...fields,
});

it(`reads a project where the inbound terms url binds its repository commit and path or is null still still still holds once more still holds once more still holds once more still holds once more (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ terms: { inbound: { commitSha: "a".repeat(40), termsUrl: "https://github.com/demo/demo/blob/" + "a".repeat(40) + "/TERMS.md" } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ terms: { inbound: { commitSha: null, termsUrl: null } } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it(`refuses a project where the inbound terms url binds its repository commit and path or is null still still still holds once more still holds once more still holds once more still holds once more does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ terms: { inbound: { commitSha: "a".repeat(40), termsUrl: "https://github.com/other/other/blob/" + "a".repeat(40) + "/TERMS.md" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { inbound: { commitSha: "a".repeat(40), termsUrl: "https://github.com/demo/demo/blob/main/TERMS.md" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { inbound: { commitSha: "a".repeat(40), termsUrl: "https://github.com/demo/demo/blob/" + "a".repeat(40) + "/" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { inbound: { commitSha: "a".repeat(40), termsUrl: "https://github.com/demo/demo/blob/" + "a".repeat(40) + "/TERMS.md?plain=1" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { inbound: { commitSha: null, termsUrl: "https://github.com/demo/demo/blob/main/TERMS.md" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ terms: { inbound: { commitSha: "a".repeat(40), termsUrl: "https://github.com/demo/demo/blob/" + "a".repeat(40) + "/..%2fsecret" } } }))).toBeUndefined();
});
