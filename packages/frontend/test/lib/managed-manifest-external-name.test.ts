// spec/backend/projects.md, external prize name
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ManagedManifest } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(ManagedManifest);
const base = { id: "p1", slug: "p1", name: "P1", headline: "H", description: "D", links: {}, repositories: [], reward: { kind: "monthly-pool" } };
const withName = (name: string) => ({ ...base, reward: { ...base.reward, externalOpportunity: { name, advertisedAmountDisplay: "$100", url: "https://example.com/prize" } } });

it("reads a managed manifest whose external opportunity name is within bounds", () => {
  for (const name of ["A", "Acme Prize", "x".repeat(160)]) expect(Result.isSuccess(decode(withName(name)))).toBe(true);
  expect(Result.isSuccess(decode(base))).toBe(true);
});

it("refuses a managed manifest whose external opportunity name is out of bounds", () => {
  for (const name of ["", "x".repeat(161)]) expect(Result.isSuccess(decode(withName(name)))).toBe(false);
});
