import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { AdminManifest } from "../../src/screens/admin/projects.ts";

const decode = Schema.decodeUnknownResult(AdminManifest);
const manifest = (reward: Record<string, unknown>) => ({
  name: "Example", slug: "example", listingTier: "listed",
  repositories: [{ id: "example/repo" }], reward,
});
const bad = ["", " ", " named", "named "];

it("reads an admin manifest naming its reward kind and chain when present", () => {
  expect(Result.isSuccess(decode(manifest({ kind: "monthly-pool", chain: "base" })))).toBe(true);
  expect(Result.isSuccess(decode(manifest({ kind: "monthly-pool", chain: null })))).toBe(true);
  expect(Result.isSuccess(decode(manifest({ kind: "monthly-pool" })))).toBe(true);
});
it("refuses an admin manifest with an unnamed or padded reward kind or chain", () => {
  for (const value of bad) {
    expect(Result.isSuccess(decode(manifest({ kind: value })))).toBe(false);
    expect(Result.isSuccess(decode(manifest({ kind: "monthly-pool", chain: value })))).toBe(false);
  }
});
