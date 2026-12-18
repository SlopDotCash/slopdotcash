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

it(`reads a project where the project slopbot ready label protected paths list at most fifty patterns still holds once more still holds once more still holds (spec/backend/readyLabelSettings.md, "Ready-label settings are bounded, off when absent or disabled, and only add protected paths")`, () => {
  expect(projectOf(projectOfFields({ slopbot: { readyLabel: { protectedPaths: [] } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ slopbot: { readyLabel: { protectedPaths: ["p0.ts", "p1.ts", "p2.ts", "p3.ts", "p4.ts", "p5.ts", "p6.ts", "p7.ts", "p8.ts", "p9.ts", "p10.ts", "p11.ts", "p12.ts", "p13.ts", "p14.ts", "p15.ts", "p16.ts", "p17.ts", "p18.ts", "p19.ts", "p20.ts", "p21.ts", "p22.ts", "p23.ts", "p24.ts", "p25.ts", "p26.ts", "p27.ts", "p28.ts", "p29.ts", "p30.ts", "p31.ts", "p32.ts", "p33.ts", "p34.ts", "p35.ts", "p36.ts", "p37.ts", "p38.ts", "p39.ts", "p40.ts", "p41.ts", "p42.ts", "p43.ts", "p44.ts", "p45.ts", "p46.ts", "p47.ts", "p48.ts", "p49.ts"] } } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it(`refuses a project where the project slopbot ready label protected paths list at most fifty patterns still holds once more still holds once more still holds does not hold (spec/backend/readyLabelSettings.md, "Ready-label settings are bounded, off when absent or disabled, and only add protected paths")`, () => {
  expect(projectOf(projectOfFields({ slopbot: { readyLabel: { protectedPaths: ["p0.ts", "p1.ts", "p2.ts", "p3.ts", "p4.ts", "p5.ts", "p6.ts", "p7.ts", "p8.ts", "p9.ts", "p10.ts", "p11.ts", "p12.ts", "p13.ts", "p14.ts", "p15.ts", "p16.ts", "p17.ts", "p18.ts", "p19.ts", "p20.ts", "p21.ts", "p22.ts", "p23.ts", "p24.ts", "p25.ts", "p26.ts", "p27.ts", "p28.ts", "p29.ts", "p30.ts", "p31.ts", "p32.ts", "p33.ts", "p34.ts", "p35.ts", "p36.ts", "p37.ts", "p38.ts", "p39.ts", "p40.ts", "p41.ts", "p42.ts", "p43.ts", "p44.ts", "p45.ts", "p46.ts", "p47.ts", "p48.ts", "p49.ts", "p50.ts"] } } }))).toBeUndefined();
});
