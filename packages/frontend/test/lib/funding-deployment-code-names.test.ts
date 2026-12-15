import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { FundingDeployment } from "../../src/screens/funding/vault/project.schema.ts";

const decode = Schema.decodeUnknownResult(FundingDeployment);
const deployment = (overrides: Record<string, unknown>) => ({
  network: "base", vault: "0xvault", asset: "0xasset", owner: "0xowner", ...overrides,
});
const bad = ["", " ", " named", "named "];

it("reads a funding deployment naming its code hashes, nulls, or none", () => {
  expect(Result.isSuccess(decode(deployment({ codeSha256: "abc123", factoryCodeSha256: "def456" })))).toBe(true);
  expect(Result.isSuccess(decode(deployment({ codeSha256: null, factoryCodeSha256: null })))).toBe(true);
  expect(Result.isSuccess(decode(deployment({})))).toBe(true);
});
it("refuses a funding deployment naming no code hash or a padded one", () => {
  for (const value of bad) {
    expect(Result.isSuccess(decode(deployment({ codeSha256: value })))).toBe(false);
    expect(Result.isSuccess(decode(deployment({ factoryCodeSha256: value })))).toBe(false);
  }
});
