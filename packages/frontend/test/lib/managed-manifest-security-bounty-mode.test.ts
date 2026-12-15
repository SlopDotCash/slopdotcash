// spec/backend/projects.md, security bounty terms
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ManagedManifest } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(ManagedManifest);
const base = { id: "p1", slug: "p1", name: "P1", headline: "H", description: "D", links: {}, repositories: [], reward: { kind: "monthly-pool" } };
const withMode = (rewardMode: string) => ({ ...base, securityBounty: { rewardMode } });

it("reads a managed manifest whose security bounty reward mode is published", () => {
  for (const rewardMode of ["separate", "bounty-only"]) expect(Result.isSuccess(decode(withMode(rewardMode)))).toBe(true);
  expect(Result.isSuccess(decode({ ...base, securityBounty: {} }))).toBe(true);
  expect(Result.isSuccess(decode(base))).toBe(true);
});

it("refuses a managed manifest whose security bounty reward mode is not published", () => {
  for (const rewardMode of ["", "monthly", "bounty_only", "Separate"]) expect(Result.isSuccess(decode(withMode(rewardMode)))).toBe(false);
});
