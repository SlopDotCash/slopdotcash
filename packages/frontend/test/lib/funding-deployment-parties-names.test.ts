import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { FundingDeployment } from "../../src/screens/funding/vault/project.schema.ts";

const decode = Schema.decodeUnknownResult(FundingDeployment);
const deployment = (overrides: Record<string, unknown>) => ({
  network: "base", vault: "0xvault", asset: "0xasset", owner: "0xowner", ...overrides,
});
const bad = ["", " ", " named", "named "];

it("reads a funding deployment naming its factory, registrar and fee recipient, nulls, or none", () => {
  expect(Result.isSuccess(decode(deployment({ factory: "0xfactory", registrar: "0xregistrar", feeRecipient: "0xfee" })))).toBe(true);
  expect(Result.isSuccess(decode(deployment({ factory: null, registrar: null, feeRecipient: null })))).toBe(true);
  expect(Result.isSuccess(decode(deployment({})))).toBe(true);
});
it("refuses a funding deployment naming no factory, registrar or fee recipient, or a padded one", () => {
  for (const value of bad) {
    expect(Result.isSuccess(decode(deployment({ factory: value })))).toBe(false);
    expect(Result.isSuccess(decode(deployment({ registrar: value })))).toBe(false);
    expect(Result.isSuccess(decode(deployment({ feeRecipient: value })))).toBe(false);
  }
});
