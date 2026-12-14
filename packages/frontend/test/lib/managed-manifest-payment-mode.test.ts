// spec/backend/projects.md, "Owner revisions publish at once against the expected revision"
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ManagedManifest } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(ManagedManifest);
const manifestOf = (paymentMode: unknown) => ({ id: "p1", slug: "p1", name: "P1", headline: "H", description: "D", links: {}, repositories: [], reward: { kind: "monthly-pool", paymentMode } });

it("reads a managed manifest whose reward names a payment mode", () => {
  for (const paymentMode of ["disabled", "enabled"]) {
    expect(Result.isSuccess(decode(manifestOf(paymentMode)))).toBe(true);
  }
});

it("refuses a managed manifest whose reward payment mode is not a payment mode", () => {
  for (const paymentMode of ["", "Enabled", "DISABLED", " enabled", "disabled ", "on", "off", "auto"]) {
    expect(Result.isSuccess(decode(manifestOf(paymentMode)))).toBe(false);
  }
});
