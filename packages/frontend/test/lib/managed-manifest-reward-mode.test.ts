// spec/backend/projects.md, "Owner revisions publish at once against the expected revision"
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ManagedManifest } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(ManagedManifest);
const manifestOf = (rewardMode: unknown) => ({ id: "p1", slug: "p1", name: "P1", headline: "H", description: "D", links: {}, repositories: [], reward: { kind: "monthly-pool" }, securityBounty: { rewardMode } });

it("reads a managed manifest whose security bounty names a reward mode", () => {
  for (const rewardMode of ["separate", "bounty-only"]) {
    expect(Result.isSuccess(decode(manifestOf(rewardMode)))).toBe(true);
  }
});

it("refuses a managed manifest whose security bounty reward mode is not a reward mode", () => {
  for (const rewardMode of ["", "Separate", "BOUNTY-ONLY", " separate", "bounty-only ", "bounty", "combined", "none"]) {
    expect(Result.isSuccess(decode(manifestOf(rewardMode)))).toBe(false);
  }
});
