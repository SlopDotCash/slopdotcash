// spec/settlement/escrow.md, "A vault starts empty with an immutable network, asset, purpose, owner and fee recipient"
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { FundingProject } from "../../src/screens/funding/vault/project.schema.ts";

const decode = Schema.decodeUnknownResult(FundingProject);
const project = (decimals: unknown) => ({ id: "demo", slug: "demo", reward: { kind: "monthly-pool", asset: { network: "base-mainnet", address: "0xasset", decimals } } });

it("reads a funding asset whose decimals fit the asset bound, or a null asset", () => {
  for (const good of [0, 6, 18, 36]) {
    expect(Result.isSuccess(decode(project(good)))).toBe(true);
  }
  expect(Result.isSuccess(decode({ id: "demo", slug: "demo", reward: { kind: "monthly-pool", asset: null } }))).toBe(true);
});

it("refuses a funding asset whose decimals pass the asset bound", () => {
  for (const bad of [37, 100, -1, 6.5, Number.POSITIVE_INFINITY, Number.NaN, "6", null]) {
    expect(Result.isSuccess(decode(project(bad)))).toBe(false);
  }
});
