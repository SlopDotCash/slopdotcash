// spec/backend/projects.md, "Owner revisions publish at once against the expected revision"
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ManagedManifest } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(ManagedManifest);
const base = { id: "p1", slug: "p1", name: "P1", headline: "H", description: "D", links: {}, repositories: [] };
const manifestOf = (intakeCap: unknown) => ({ ...base, reward: { kind: "monthly-pool" }, slopbot: { intakeCap } });

it("reads a managed manifest whose intake cap is a whole number from 1 to 500", () => {
  for (const intakeCap of [1, 50, 500]) expect(Result.isSuccess(decode(manifestOf(intakeCap)))).toBe(true);
});

it("refuses a managed manifest whose intake cap is not a whole number from 1 to 500", () => {
  for (const intakeCap of [0, -1, 501, 10000, 2.5]) expect(Result.isSuccess(decode(manifestOf(intakeCap)))).toBe(false);
});
