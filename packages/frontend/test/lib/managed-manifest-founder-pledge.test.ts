// spec/backend/projects.md, "Owner revisions publish at once against the expected revision"
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ManagedManifest } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(ManagedManifest);
const base = { id: "p1", slug: "p1", name: "P1", headline: "H", description: "D", links: {}, repositories: [] };
const manifestOf = (basisPoints: unknown) => ({ ...base, reward: { kind: "external-prize-share", externalOpportunity: { name: "Prize", advertisedAmountDisplay: "$1", url: "https://example.com", founderPledge: { githubId: "123", basisPoints } } } });

it("reads a managed manifest whose founder pledge is whole basis points from 1 to 10000", () => {
  for (const basisPoints of [1, 2500, 10000]) expect(Result.isSuccess(decode(manifestOf(basisPoints)))).toBe(true);
});

it("refuses a managed manifest whose founder pledge is not whole basis points from 1 to 10000", () => {
  for (const basisPoints of [0, -100, 10001, 20000, 12.5]) expect(Result.isSuccess(decode(manifestOf(basisPoints)))).toBe(false);
});
