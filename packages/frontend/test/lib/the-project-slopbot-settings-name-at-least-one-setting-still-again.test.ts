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

it('reads a project where the project slopbot settings name at least one setting still (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ slopbot: { seasons: true } }))).toBeDefined();
  expect(projectOf(projectOfFields({ slopbot: { automaticClosure: false } }))).toBeDefined();
  expect(projectOf(projectOfFields({ slopbot: { intakeCap: 10 } }))).toBeDefined();
  expect(projectOf(projectOfFields({ slopbot: { intakeCap: 0 } }))).toBeDefined();
  expect(projectOf(projectOfFields({ slopbot: { catchUpHistory: [{ startedAt: "2026-01-01T00:00:00.000Z" }] } }))).toBeDefined();
  expect(projectOf(projectOfFields({ slopbot: { catchUpUntil: "2026-01-15T00:00:00.000Z" } }))).toBeDefined();
  expect(projectOf(projectOfFields({ slopbot: { readyLabel: { enabled: true, approvals: 1, maxChangedLines: 400, maxChangedFiles: 20, protectedPaths: ["docs/legal/"] } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ slopbot: { submissionFee: { enabled: true, amountMinor: "2000000" } } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it('refuses a project where the project slopbot settings name at least one setting still does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ slopbot: {} }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { unknownSetting: true } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { seasons: "yes" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { intakeCap: "ten" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { closureScope: "everything" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { catchUpHistory: null } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { catchUpHistory: false } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { catchUpHistory: [] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { catchUpHistory: [{ startedAt: "not-a-date" }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { catchUpUntil: "not-a-date" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { catchUpUntil: "" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { intakeCap: -1 } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { intakeCap: 1.5 } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { readyLabel: "" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { readyLabel: {} } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { readyLabel: { enabled: true, approvals: 0, maxChangedLines: 400, maxChangedFiles: 20, protectedPaths: [] } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { submissionFee: false } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { submissionFee: {} } }))).toBeUndefined();
});
