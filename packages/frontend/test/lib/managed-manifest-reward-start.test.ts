// spec/backend/projects.md, reward start
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ManagedManifest } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(ManagedManifest);
const base = { id: "p1", slug: "p1", name: "P1", headline: "H", description: "D", links: {}, repositories: [], reward: { kind: "monthly-pool" } };

it("reads a managed manifest whose reward start is an exact UTC instant", () => {
  for (const rewardStartAt of ["2026-01-01T00:00:00.000Z", "2026-12-15T07:45:59.123Z"]) expect(Result.isSuccess(decode({ ...base, reward: { ...base.reward, rewardStartAt } }))).toBe(true);
  expect(Result.isSuccess(decode(base))).toBe(true);
});

it("refuses a managed manifest whose reward start is not an exact UTC instant", () => {
  for (const rewardStartAt of ["2026-01-01", "2026-01-01T00:00:00Z", "2026-02-30T00:00:00.000Z", "2026-13-01T00:00:00.000Z", ""]) expect(Result.isSuccess(decode({ ...base, reward: { ...base.reward, rewardStartAt } }))).toBe(false);
});
