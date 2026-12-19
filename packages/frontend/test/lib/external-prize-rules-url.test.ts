import { definitionProblem } from "@repo/backend/projects/definition";
import { expect, it } from "vitest";
import { projectOf } from "../../src/screens/projects/project.schema.ts";
import { filled } from "../../src/screens/setup/proposal/fixtures.ts";
import { proposalErrors } from "../../src/screens/setup/proposal/form.ts";
import { draftManifest } from "../../src/screens/setup/proposal/manifest.ts";

const cited = `(spec/backend/projects.md, "An external prize opens through self-service with its rules, its event window and its founder's pledge, before the event starts")`;
const now = "2026-11-17T12:00:00.000Z";

const record = (fields: Record<string, unknown> = {}) => ({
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

const prize = (rulesUrl?: string) => record({ terms: { externalPrize: rulesUrl === undefined ? {} : { rulesUrl } } });

it.each([
  ["literal space in path", "https://example.org/Prize Rules.pdf"],
  ["encoded space in path", "https://example.org/Prize%20Rules.pdf"],
  ["uppercase scheme", "HTTPS://example.org/Prize%20Rules.pdf"],
  ["500-character address", "https://example.org/" + "a".repeat(480)],
])(`reads an external prize whose proposal the backend accepts, with a rules URL with a %s ${cited}`, (_, prizeRulesUrl) => {
  const proposal = {
    ...filled,
    fundingMode: "external-prize",
    prizeName: "Partner Hackathon",
    prizeOrganizer: "Partner Foundation",
    prizeAmountDisplay: "$50,000",
    prizeRulesUrl,
    prizeRulesSha256: "a".repeat(64),
    prizeStartAt: "2026-12-01T00:00",
    prizeDeadlineAt: "2026-12-15T00:00",
    prizeFounderPledge: "25",
  };
  expect(proposalErrors(proposal, Date.parse(now))).toEqual({});
  const { manifest } = draftManifest({ proposal, actor: undefined, valid: true, now });
  expect(definitionProblem(manifest, {})).toBeUndefined();
  expect(projectOf(manifest)?.id).toBe(manifest.id);
});

it(`reads a project with an allowed HTTPS rules URL, a historical empty-label host, or no external prize ${cited}`, () => {
  expect(projectOf(prize("https://example.com/rules.pdf"))).toBeDefined();
  expect(projectOf(prize("https://example..com/rules.pdf"))).toBeDefined();
  expect(projectOf(record({ terms: { externalPrize: null } }))).toBeDefined();
  expect(projectOf(record())).toBeDefined();
});

it(`refuses a project whose external prize rules URL is not an allowed HTTPS URL ${cited}`, () => {
  expect(projectOf(prize("http://example.com/rules.pdf"))).toBeUndefined();
  expect(projectOf(prize("https://user:secret@example.com/rules.pdf"))).toBeUndefined();
  expect(projectOf(prize("https://example.com/rules.pdf#page"))).toBeUndefined();
  expect(projectOf(prize("https://\\example.com/rules.pdf"))).toBeUndefined();
  expect(projectOf(prize("https://example.org/" + "a".repeat(481)))).toBeUndefined();
  expect(projectOf(prize(""))).toBeUndefined();
  expect(projectOf(prize())).toBeUndefined();
});
