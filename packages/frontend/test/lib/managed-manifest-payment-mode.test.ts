// spec/backend/projects.md, "Owner revisions publish at once against the expected revision"
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ManagedManifest } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(ManagedManifest);
const base = { id: "p1", slug: "p1", name: "P1", headline: "H", description: "D", links: {}, repositories: [] };
const manifestOf = (paymentMode: unknown) => ({ ...base, reward: { kind: "monthly-pool", paymentMode } });

it("reads a managed manifest whose payment mode is disabled or enabled", () => {
  for (const paymentMode of ["disabled", "enabled"]) expect(Result.isSuccess(decode(manifestOf(paymentMode)))).toBe(true);
  expect(Result.isSuccess(decode({ ...base, reward: { kind: "monthly-pool" } }))).toBe(true);
});

it("refuses a managed manifest whose payment mode is neither disabled nor enabled", () => {
  for (const paymentMode of ["", "ENABLED", "pending", "on", "disabled "]) expect(Result.isSuccess(decode(manifestOf(paymentMode)))).toBe(false);
});
