// spec/backend/projects.md, managed manifest identity
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ManagedManifest } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(ManagedManifest);
const base = { id: "demo", slug: "demo", name: "Demo Project", headline: "A demo project", description: "A demo project description.", links: {}, repositories: [], reward: { kind: "monthly-pool" } };

const withRulesUrl = (rulesUrl: string) => ({ ...base, terms: { externalPrize: { organizer: "Demo Org", rulesUrl, rulesSha256: null } } });

it("reads a managed manifest whose external prize rules URL is an HTTPS URL within bounds", () => {
  for (const rulesUrl of ["https://example.com/rules", "https://example.com/" + "a".repeat(480)]) expect(Result.isSuccess(decode(withRulesUrl(rulesUrl)))).toBe(true);
});

it("refuses a managed manifest whose external prize rules URL is not an HTTPS URL within bounds", () => {
  for (const rulesUrl of ["", "http://example.com/rules", "javascript:alert(1)", "https://", "https://example.com/" + "a".repeat(500)]) expect(Result.isSuccess(decode(withRulesUrl(rulesUrl)))).toBe(false);
});
