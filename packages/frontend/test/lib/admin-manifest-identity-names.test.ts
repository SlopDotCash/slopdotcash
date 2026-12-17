import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { AdminManifest } from "../../src/screens/admin/projects.ts";

const decode = Schema.decodeUnknownResult(AdminManifest);
const manifest = (name: string, slug: string) => ({
  name, slug, listingTier: "listed", repositories: [], reward: { kind: "monthly-pool" },
});
const bad = ["", " ", " named", "named "];

it("reads an admin manifest naming its project and slug", () => {
  expect(Result.isSuccess(decode(manifest("Slop Cash", "slop")))).toBe(true);
});
it("refuses an admin manifest with an unnamed or padded project name or slug", () => {
  for (const value of bad) {
    expect(Result.isSuccess(decode(manifest(value, "slop")))).toBe(false);
    expect(Result.isSuccess(decode(manifest("Slop Cash", value)))).toBe(false);
  }
});
