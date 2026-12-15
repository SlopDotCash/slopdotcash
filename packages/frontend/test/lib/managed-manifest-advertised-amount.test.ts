// spec/backend/projects.md, external opportunity
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ManagedManifest } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(ManagedManifest);
const base = { id: "p1", slug: "p1", name: "P1", headline: "H", description: "D", links: {}, repositories: [], reward: { kind: "monthly-pool" } };
const withAmount = (advertisedAmountDisplay: string) => ({ ...base, reward: { ...base.reward, externalOpportunity: { name: "Prize", advertisedAmountDisplay, url: "https://example.com" } } });

it("reads a managed manifest whose advertised amount display is within bounds", () => {
  for (const amount of ["$100", "10,000 USDC", "x".repeat(80)]) expect(Result.isSuccess(decode(withAmount(amount)))).toBe(true);
  expect(Result.isSuccess(decode(base))).toBe(true);
});

it("refuses a managed manifest whose advertised amount display is out of bounds", () => {
  for (const amount of ["", "x".repeat(81)]) expect(Result.isSuccess(decode(withAmount(amount)))).toBe(false);
});
