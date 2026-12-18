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

it('reads a project where the project slopbot submission fee amount runs from one million to ten million minor units still still still still still still still still holds (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ slopbot: { submissionFee: { enabled: true, amountMinor: "1000000" } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ slopbot: { submissionFee: { enabled: true, amountMinor: "10000000" } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ slopbot: { submissionFee: { enabled: false } } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
  expect(projectOf(projectOfFields({ slopbot: { submissionFee: { enabled: true } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ slopbot: { submissionFee: { enabled: false, amountMinor: "2000000" } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ slopbot: { submissionFee: true } }))).toBeDefined();
  expect(projectOf(projectOfFields({ slopbot: { submissionFee: false } }))).toBeDefined();
});

it('refuses a project where the project slopbot submission fee amount runs from one million to ten million minor units still still still still still still still still holds does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ slopbot: { submissionFee: { enabled: true, amountMinor: "999999" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { submissionFee: { enabled: true, amountMinor: "10000001" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { submissionFee: { enabled: true, amountMinor: "02000000" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { submissionFee: { enabled: true, amountMinor: "0" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { submissionFee: { enabled: false, amountMinor: "500000" } } }))).toBeUndefined();
});
