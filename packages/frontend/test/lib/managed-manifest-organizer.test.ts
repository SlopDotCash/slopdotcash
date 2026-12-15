// spec/backend/projects.md, external prize terms
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ManagedManifest } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(ManagedManifest);
const base = { id: "p1", slug: "p1", name: "P1", headline: "H", description: "D", links: {}, repositories: [], reward: { kind: "monthly-pool" } };
const withOrganizer = (organizer: string) => ({ ...base, terms: { externalPrize: { organizer, rulesUrl: "https://example.com/rules", rulesSha256: null } } });

it("reads a managed manifest whose external prize organizer is within bounds", () => {
  for (const organizer of ["A", "Acme Foundation", "x".repeat(160)]) expect(Result.isSuccess(decode(withOrganizer(organizer)))).toBe(true);
  expect(Result.isSuccess(decode(base))).toBe(true);
});

it("refuses a managed manifest whose external prize organizer is out of bounds", () => {
  for (const organizer of ["", "x".repeat(161)]) expect(Result.isSuccess(decode(withOrganizer(organizer)))).toBe(false);
});
