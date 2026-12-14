// spec/backend/projects.md, "Owner revisions publish at once against the expected revision"
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ManagedManifest } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(ManagedManifest);
const base = { id: "p1", slug: "p1", name: "P1", headline: "H", description: "D", links: {}, repositories: [] };
const manifestOf = (monthlyCapMinor: unknown) => ({ ...base, reward: { kind: "monthly-pool", monthlyCapMinor } });

it("reads a managed manifest whose monthly cap is canonical integer minor units", () => {
  for (const monthlyCapMinor of ["0", "10000", "1000000"]) expect(Result.isSuccess(decode(manifestOf(monthlyCapMinor)))).toBe(true);
});

it("refuses a managed manifest whose monthly cap is not canonical integer minor units", () => {
  for (const monthlyCapMinor of ["", "-1", "01", "1.5", "1e6", " 100", "abc"]) expect(Result.isSuccess(decode(manifestOf(monthlyCapMinor)))).toBe(false);
});
