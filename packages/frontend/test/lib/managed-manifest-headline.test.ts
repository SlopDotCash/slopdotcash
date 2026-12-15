// spec/backend/projects.md, managed manifest headline
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ManagedManifest } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(ManagedManifest);
const withHeadline = (headline: string) => ({ id: "demo", slug: "demo", name: "Demo", headline, description: "A demo project description.", links: {}, repositories: [], reward: { kind: "monthly-pool" } });

it("reads a managed manifest whose headline is within bounds", () => {
  for (const headline of ["12345678", "A demo project", "a".repeat(120)]) expect(Result.isSuccess(decode(withHeadline(headline)))).toBe(true);
});

it("refuses a managed manifest whose headline is outside bounds", () => {
  for (const headline of ["", "short", "1234567", "a".repeat(121), "a".repeat(300)]) expect(Result.isSuccess(decode(withHeadline(headline)))).toBe(false);
});
