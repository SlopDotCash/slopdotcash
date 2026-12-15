import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { FundingDeployment } from "../../src/screens/funding/vault/project.schema.ts";

const decode = Schema.decodeUnknownResult(FundingDeployment);
const upgrade = {
  vaultImplementation: "0xvimpl", vaultImplementationCodeSha256: "aa",
  factoryImplementation: "0xfimpl", factoryImplementationCodeSha256: "bb",
};
const deployment = (overrides: Record<string, unknown>) => ({
  network: "base", vault: "0xvault", asset: "0xasset", owner: "0xowner", evmUpgrade: upgrade, ...overrides,
});
const bad = ["", " ", " named", "named "];

it("reads a funding deployment naming its EVM upgrade implementations, a null upgrade, or none", () => {
  expect(Result.isSuccess(decode(deployment({})))).toBe(true);
  expect(Result.isSuccess(decode(deployment({ evmUpgrade: null })))).toBe(true);
  const { evmUpgrade: _drop, ...none } = deployment({});
  expect(Result.isSuccess(decode(none))).toBe(true);
});
it("refuses an EVM upgrade naming no implementation or code hash, or a padded one", () => {
  for (const value of bad) {
    for (const field of Object.keys(upgrade)) {
      expect(Result.isSuccess(decode(deployment({ evmUpgrade: { ...upgrade, [field]: value } })))).toBe(false);
    }
  }
});
