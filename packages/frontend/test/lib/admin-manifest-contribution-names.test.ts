import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { AdminManifest } from "../../src/screens/admin/projects.ts";

const decode = Schema.decodeUnknownResult(AdminManifest);
const manifest = (contribution?: Record<string, string>) => ({
  name: "Slop Cash", slug: "slop", listingTier: "listed", repositories: [],
  reward: { kind: "monthly-pool" }, ...(contribution === undefined ? {} : { contribution }),
});
const bad = ["", " ", " named", "named "];

it("reads an admin manifest naming its contribution entries", () => {
  expect(Result.isSuccess(decode(manifest({ scope: "frontend fixes" })))).toBe(true);
  expect(Result.isSuccess(decode(manifest({})))).toBe(true);
  expect(Result.isSuccess(decode(manifest()))).toBe(true);
});
it("refuses an admin manifest with an unnamed or padded contribution entry", () => {
  for (const value of bad) {
    expect(Result.isSuccess(decode(manifest({ scope: value })))).toBe(false);
  }
});
