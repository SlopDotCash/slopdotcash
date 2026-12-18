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

it(`reads a project where the project image is a small webp or jpeg data url still holds (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ image: "data:image/webp;base64,UklGRgQAAABXRUJQ" }))).toBeDefined();
  expect(projectOf(projectOfFields({ image: "data:image/jpeg;base64,/9j/2Q==" }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it(`refuses a project where the project image is a small webp or jpeg data url still holds does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ image: "data:image/png;base64,iVBORw0KGgo=" }))).toBeUndefined();
  expect(projectOf(projectOfFields({ image: "https://example.com/demo.webp" }))).toBeUndefined();
  expect(projectOf(projectOfFields({ image: "data:image/webp;base64,/9j/2Q==" }))).toBeUndefined();
  expect(projectOf(projectOfFields({ image: "data:image/jpeg;base64,UklGRgQAAABXRUJQ" }))).toBeUndefined();
  expect(projectOf(projectOfFields({ image: "data:image/webp;base64," + "A".repeat(16384) }))).toBeUndefined();
});
