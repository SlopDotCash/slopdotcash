// spec/backend/projects.md, managed manifest identity
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ManagedManifest } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(ManagedManifest);
const withName = (name: string) => ({ id: "demo", slug: "demo", name, headline: "A demo project", description: "A demo project description.", links: {}, repositories: [], reward: { kind: "monthly-pool" } });

it("reads a managed manifest whose name is within bounds", () => {
  for (const name of ["ab", "Demo Project", "a".repeat(80)]) expect(Result.isSuccess(decode(withName(name)))).toBe(true);
});

it("refuses a managed manifest whose name is outside bounds", () => {
  for (const name of ["", "a", "a".repeat(81), "a".repeat(200)]) expect(Result.isSuccess(decode(withName(name)))).toBe(false);
});
