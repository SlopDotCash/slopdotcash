// spec/backend/projects.md, "An external prize opens through self-service with its rules, its event window and its founder's pledge, before the event starts"
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ManagedManifest } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(ManagedManifest);
const base = { id: "p1", slug: "p1", name: "P1", headline: "H", description: "D", links: {}, repositories: [] };
const manifestOf = (basisPoints: unknown) => ({
  ...base,
  reward: { kind: "external-prize-share", externalOpportunity: { name: "Cup", advertisedAmountDisplay: "$100", url: "https://example.com/cup", founderPledge: { githubId: "1200", basisPoints } } },
});

it("reads a managed manifest whose founder pledge is whole basis points from 1 to 10000", () => {
  for (const basisPoints of [1, 5000, 10000]) expect(Result.isSuccess(decode(manifestOf(basisPoints)))).toBe(true);
});

it("refuses a managed manifest whose founder pledge is outside 1 to 10000 basis points or fractional", () => {
  for (const basisPoints of [0, 10001, -5, 1.5, Number.NaN, "5000"]) expect(Result.isSuccess(decode(manifestOf(basisPoints)))).toBe(false);
});
