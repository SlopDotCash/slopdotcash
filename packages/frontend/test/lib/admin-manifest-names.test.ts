import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { AdminManifest } from "../../src/screens/admin/projects.ts";

const decode = Schema.decodeUnknownResult(AdminManifest);
const manifest = (listingTier: string, repositories: Array<{ id: string }>) => ({
  name: "Slop", slug: "slop", listingTier, repositories, reward: { kind: "monthly-pool" },
});
const bad = ["", " ", " named", "named "];

it("reads an admin manifest naming its listing tier and repositories", () => {
  expect(Result.isSuccess(decode(manifest("listed", [{ id: "repo-1" }])))).toBe(true);
  expect(Result.isSuccess(decode(manifest("listed", [])))).toBe(true);
});
it("refuses an admin manifest with an unnamed or padded listing tier or repository id", () => {
  for (const value of bad) {
    expect(Result.isSuccess(decode(manifest(value, [])))).toBe(false);
    expect(Result.isSuccess(decode(manifest("listed", [{ id: value }])))).toBe(false);
  }
});
