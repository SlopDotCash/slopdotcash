// spec/backend/projects.md, "Owner revisions publish at once against the expected revision"
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ManagedManifest } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(ManagedManifest);
const base = { id: "p1", slug: "p1", name: "P1", headline: "H", description: "D", links: {}, repositories: [], reward: { kind: "monthly-pool" } };
const manifestOf = (rulesSha256: unknown) => ({ ...base, terms: { externalPrize: { organizer: "O", rulesUrl: "https://example.com/rules", rulesSha256 } } });

it("reads a managed manifest whose external prize rules digest is 64 lowercase hex or null", () => {
  for (const rulesSha256 of [null, "a".repeat(64), "0123456789abcdef".repeat(4)]) expect(Result.isSuccess(decode(manifestOf(rulesSha256)))).toBe(true);
});

it("refuses a managed manifest whose external prize rules digest is not 64 lowercase hex", () => {
  for (const rulesSha256 of ["", "A".repeat(64), "a".repeat(63), "a".repeat(65), "g".repeat(64)]) expect(Result.isSuccess(decode(manifestOf(rulesSha256)))).toBe(false);
});
