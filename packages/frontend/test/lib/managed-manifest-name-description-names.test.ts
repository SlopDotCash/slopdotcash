import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ManagedManifest } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(ManagedManifest);
const manifest = (overrides: Record<string, unknown>) => ({
  id: "project-1", slug: "project", name: "Project", headline: "A headline",
  description: "A description", links: {}, repositories: [], reward: { kind: "monthly-pool" },
  ...overrides,
});
const bad = ["", " ", " named", "named "];

it("reads a managed manifest naming its name and description", () => {
  expect(Result.isSuccess(decode(manifest({})))).toBe(true);
});
it("refuses a managed manifest naming no name or description, or a padded one", () => {
  for (const value of bad) {
    expect(Result.isSuccess(decode(manifest({ name: value })))).toBe(false);
    expect(Result.isSuccess(decode(manifest({ description: value })))).toBe(false);
  }
});
