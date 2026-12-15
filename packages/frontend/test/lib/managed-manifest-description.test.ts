// spec/backend/projects.md, managed manifest description
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ManagedManifest } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(ManagedManifest);
const withDescription = (description: string) => ({ id: "demo", slug: "demo", name: "Demo", headline: "A demo project", description, links: {}, repositories: [], reward: { kind: "monthly-pool" } });

it("reads a managed manifest whose description is within bounds", () => {
  for (const description of ["a".repeat(24), "A demo project description.", "a".repeat(600)]) expect(Result.isSuccess(decode(withDescription(description)))).toBe(true);
});

it("refuses a managed manifest whose description is outside bounds", () => {
  for (const description of ["", "too short", "a".repeat(23), "a".repeat(601), "a".repeat(1000)]) expect(Result.isSuccess(decode(withDescription(description)))).toBe(false);
});
