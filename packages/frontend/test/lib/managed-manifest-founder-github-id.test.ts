// spec/backend/projects.md, "Owner revisions publish at once against the expected revision"
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ManagedManifest } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(ManagedManifest);
const base = { id: "p1", slug: "p1", name: "P1", headline: "H", description: "D", links: {}, repositories: [], reward: { kind: "monthly-pool" } };

const manifestOf = (githubId: unknown) => ({ ...base, reward: { kind: "monthly-pool", externalOpportunity: { name: "Prize", advertisedAmountDisplay: "1", url: "https://example.com", founderPledge: { githubId, basisPoints: 500 } } } });
it("reads a managed manifest whose founder pledge github id is a numeric GitHub id", () => {
  for (const v of ["1", "123456789", "9".repeat(40)]) expect(Result.isSuccess(decode(manifestOf(v)))).toBe(true);
});
it("refuses a managed manifest whose founder pledge github id is not a numeric GitHub id", () => {
  for (const v of ["", "0", "01", "-1", "1.5", "1e6", " 12", "abc", "9".repeat(41)]) expect(Result.isSuccess(decode(manifestOf(v)))).toBe(false);
});
