import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ManagedManifest } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(ManagedManifest);
const manifest = (id: string) => ({
  id, slug: "project", name: "Project", headline: "A headline",
  description: "A description", links: {}, repositories: [], reward: { kind: "monthly-pool" },
});
const bad = ["", " ", " named", "named "];

it("reads a managed manifest naming its id", () => {
  expect(Result.isSuccess(decode(manifest("project-1")))).toBe(true);
});
it("refuses a managed manifest naming no id, or a padded one", () => {
  for (const value of bad) {
    expect(Result.isSuccess(decode(manifest(value)))).toBe(false);
  }
});
