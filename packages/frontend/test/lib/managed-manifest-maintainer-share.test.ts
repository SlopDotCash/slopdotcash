// spec/backend/projects.md, "Owner revisions publish at once against the expected revision"
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ManagedManifest } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(ManagedManifest);
const base = { id: "p1", slug: "p1", name: "P1", headline: "H", description: "D", links: {}, repositories: [] };
const manifestOf = (maintainerShare: unknown) => ({ ...base, reward: { kind: "monthly-pool", maintainerShare } });

it("reads a managed manifest whose maintainer share is whole basis points from 1 to 3000", () => {
  for (const maintainerShare of [1, 500, 2000, 3000]) expect(Result.isSuccess(decode(manifestOf(maintainerShare)))).toBe(true);
});

it("refuses a managed manifest whose maintainer share is not whole basis points from 1 to 3000", () => {
  for (const maintainerShare of [0, -100, 3001, 10000, 12.5]) expect(Result.isSuccess(decode(manifestOf(maintainerShare)))).toBe(false);
});
