// spec/backend/projects.md, "An external prize opens through self-service with its rules, its event window and its founder's pledge, before the event starts"
import { expect, it } from "vitest";
import { projectOf } from "../src/screens/projects/project.schema.ts";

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

it("reads a project whose external prize reward has a monthly cap of 0, and any monthly pool", () => {
  expect(projectOf(projectOfFields({ reward: { kind: "external-prize-share", monthlyCapMinor: "0", monthlyCapDisplay: "$0 platform pool", chain: null } }))).toBeDefined();
  expect(projectOf(projectOfFields({ reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base" } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it("refuses a project whose external prize reward has a nonzero monthly cap", () => {
  expect(projectOf(projectOfFields({ reward: { kind: "external-prize-share", monthlyCapMinor: "500000000", monthlyCapDisplay: "$0 platform pool", chain: null } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { kind: "external-prize-share", monthlyCapMinor: "1", monthlyCapDisplay: "$0 platform pool", chain: null } }))).toBeUndefined();
});
