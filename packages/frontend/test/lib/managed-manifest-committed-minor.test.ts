// spec/backend/projects.md, "Owner revisions publish at once against the expected revision"
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ManagedManifest } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(ManagedManifest);
const base = { id: "p1", slug: "p1", name: "P1", headline: "H", description: "D", links: {}, repositories: [] };
const manifestOf = (committedMinor: unknown) => ({ ...base, reward: { kind: "monthly-pool", committedMinor } });

it("reads a managed manifest whose committed amount is canonical integer minor units", () => {
  for (const committedMinor of ["0", "50000"]) expect(Result.isSuccess(decode(manifestOf(committedMinor)))).toBe(true);
});

it("refuses a managed manifest whose committed amount is not canonical integer minor units", () => {
  for (const committedMinor of ["", "-5", "007", "2.5", "+10", "10 "]) expect(Result.isSuccess(decode(manifestOf(committedMinor)))).toBe(false);
});
