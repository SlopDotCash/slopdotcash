// spec/backend/projects.md, "The maintainer share is an owner setting whose history only the server writes"
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ManagedManifest } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(ManagedManifest);
const base = { id: "p1", slug: "p1", name: "P1", headline: "H", description: "D", links: {}, repositories: [], reward: { kind: "monthly-pool" } };

it("reads a managed manifest whose maintainer share is whole basis points in range", () => {
  for (const maintainerShare of [1, 1500, 3000]) expect(Result.isSuccess(decode({ ...base, reward: { ...base.reward, maintainerShare } }))).toBe(true);
  expect(Result.isSuccess(decode(base))).toBe(true);
});

it("refuses a managed manifest whose maintainer share is not whole basis points in range", () => {
  for (const maintainerShare of [0, -1, 3001, 1.5, Number.NaN]) expect(Result.isSuccess(decode({ ...base, reward: { ...base.reward, maintainerShare } }))).toBe(false);
});
