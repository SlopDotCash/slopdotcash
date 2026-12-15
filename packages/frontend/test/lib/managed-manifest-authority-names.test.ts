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

it("reads a managed manifest naming its authority repository, or none", () => {
  expect(Result.isSuccess(decode(manifest({ authority: { repositoryId: "123", repositoryNodeId: "R_123" } })))).toBe(true);
  expect(Result.isSuccess(decode(manifest({})))).toBe(true);
});
it("refuses a managed manifest whose authority names no repository, or a padded one", () => {
  for (const value of bad) {
    expect(Result.isSuccess(decode(manifest({ authority: { repositoryId: value, repositoryNodeId: "R_123" } })))).toBe(false);
    expect(Result.isSuccess(decode(manifest({ authority: { repositoryId: "123", repositoryNodeId: value } })))).toBe(false);
  }
});
