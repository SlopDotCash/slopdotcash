// spec/backend/projects.md, "Owner revisions publish at once against the expected revision"
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ManagedManifest } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(ManagedManifest);
const base = { id: "p1", slug: "p1", name: "P1", headline: "H", description: "D", links: {}, repositories: [], reward: { kind: "monthly-pool" } };

it("reads a managed manifest whose reward kind is a published kind", () => {
  for (const kind of ["monthly-pool", "external-prize-share"]) expect(Result.isSuccess(decode({ ...base, reward: { kind } }))).toBe(true);
});

it("refuses a managed manifest whose reward kind is not a published kind", () => {
  for (const kind of ["", "MONTHLY-POOL", "pool", "prize", "monthly-pool "]) expect(Result.isSuccess(decode({ ...base, reward: { kind } }))).toBe(false);
});
