// spec/backend/projects.md, managed manifest identity
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ManagedManifest } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(ManagedManifest);
const base = { id: "demo", slug: "demo", name: "Demo Project", headline: "A demo project", description: "A demo project description.", links: {}, repositories: [], reward: { kind: "monthly-pool" } };
const withFee = (submissionFee: unknown) => decode({ ...base, slopbot: { submissionFee } });

it("reads a managed manifest whose submission fee is a bounded setting", () => {
  for (const fee of [{ enabled: true, amountMinor: "2500000" }, { enabled: false }, { enabled: true, amountMinor: "1000000", standingDeposits: true }, { enabled: true, amountMinor: "10000000" }, { enabled: true, amountMinor: "9999999" }]) expect(Result.isSuccess(withFee(fee))).toBe(true);
});

it("refuses a managed manifest whose submission fee is not a bounded setting", () => {
  for (const fee of ["yes", 42, null, { enabled: "true" }, { amountMinor: "2500000" }, { enabled: true, amountMinor: "999999" }, { enabled: true, amountMinor: "10000001" }, { enabled: true, amountMinor: "02500000" }, { enabled: true, amountMinor: 2500000 }, { enabled: true, standingDeposits: "yes" }]) expect(Result.isSuccess(withFee(fee))).toBe(false);
});
