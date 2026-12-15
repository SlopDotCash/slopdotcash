// spec/backend/projects.md, managed manifest identity
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ManagedManifest } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(ManagedManifest);
const base = { id: "demo", slug: "demo", name: "Demo Project", headline: "A demo project", description: "A demo project description.", links: {}, repositories: [], reward: { kind: "monthly-pool" } };

it("reads a managed manifest whose contribution entries are within bounds", () => {
  for (const contribution of [{ approvedScope: "Fix bugs" }, { approvedScope: "a".repeat(2000) }, {}]) expect(Result.isSuccess(decode({ ...base, contribution }))).toBe(true);
});

it("refuses a managed manifest whose contribution entry is overlong", () => {
  for (const contribution of [{ approvedScope: "a".repeat(2001) }, { maintainerNotes: "b".repeat(5000) }]) expect(Result.isSuccess(decode({ ...base, contribution }))).toBe(false);
});
