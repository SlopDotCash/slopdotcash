import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ManagedManifest } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(ManagedManifest);
const manifest = (slopbot: object) => ({
  id: "project-1", slug: "slop", name: "Slop", headline: "Slop", description: "Slop",
  slopbot, links: {}, repositories: [], reward: { kind: "monthly-pool" },
});
const bad = ["", " ", " named", "named "];

it("reads a managed manifest naming its slopbot closure scope and catch-up deadline when present", () => {
  expect(Result.isSuccess(decode(manifest({ closureScope: "stale", catchUpUntil: "2026-12-31" })))).toBe(true);
  expect(Result.isSuccess(decode(manifest({})))).toBe(true);
});
it("refuses a managed manifest with an unnamed or padded slopbot closure scope or catch-up deadline", () => {
  for (const value of bad) {
    expect(Result.isSuccess(decode(manifest({ closureScope: value })))).toBe(false);
    expect(Result.isSuccess(decode(manifest({ catchUpUntil: value })))).toBe(false);
  }
});
