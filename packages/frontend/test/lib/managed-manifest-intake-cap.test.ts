// spec/backend/intakeCap.md, "A recent count at or above the cap of an active project pauses it"
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ManagedManifest } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(ManagedManifest);
const base = { id: "p1", slug: "p1", name: "P1", headline: "H", description: "D", links: {}, repositories: [], reward: { kind: "monthly-pool" } };

it("reads a managed manifest whose intake cap is a whole number in range", () => {
  for (const intakeCap of [1, 250, 500]) expect(Result.isSuccess(decode({ ...base, slopbot: { intakeCap } }))).toBe(true);
  expect(Result.isSuccess(decode(base))).toBe(true);
});

it("refuses a managed manifest whose intake cap is not a whole number in range", () => {
  for (const intakeCap of [0, -1, 501, 1.5, Number.NaN]) expect(Result.isSuccess(decode({ ...base, slopbot: { intakeCap } }))).toBe(false);
});
