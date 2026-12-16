import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ManagedManifest } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(ManagedManifest);
const manifest = (extra: object) => ({
  id: "project-1", slug: "slop", name: "Slop", headline: "Slop", description: "Slop",
  links: {}, repositories: [], reward: { kind: "monthly-pool" }, ...extra,
});
const bad = ["", " ", " named", "named "];

it("reads a managed manifest naming its catch-up history start and security bounty reward mode when present", () => {
  expect(Result.isSuccess(decode(manifest({ slopbot: { catchUpHistory: [{ startedAt: "2026-12-16" }] }, securityBounty: { rewardMode: "separate" } })))).toBe(true);
  expect(Result.isSuccess(decode(manifest({})))).toBe(true);
});
it("refuses a managed manifest with an unnamed or padded catch-up history start or security bounty reward mode", () => {
  for (const value of bad) {
    expect(Result.isSuccess(decode(manifest({ slopbot: { catchUpHistory: [{ startedAt: value }] } })))).toBe(false);
    expect(Result.isSuccess(decode(manifest({ securityBounty: { rewardMode: value } })))).toBe(false);
  }
});
