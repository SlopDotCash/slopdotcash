// spec/settlement/escrow.md, "A vault starts empty with an immutable network, asset, purpose, owner and fee recipient"
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { FundingProject } from "../../src/screens/funding/vault/project.schema.ts";

const decode = Schema.decodeUnknownResult(FundingProject);
const project = (asset: unknown) => ({ id: "demo", slug: "demo", reward: { kind: "monthly-pool", asset } });

it("reads a funding asset that names its network and address", () => {
  expect(Result.isSuccess(decode(project(null)))).toBe(true);
  expect(Result.isSuccess(decode(project({ network: "base-mainnet", address: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", decimals: 6 })))).toBe(true);
});

it("refuses a funding asset with a blank or padded network or address", () => {
  for (const bad of ["", " ", " base-mainnet", "base-mainnet ", 42, null]) {
    expect(Result.isSuccess(decode(project({ network: bad, address: "0xasset", decimals: 6 })))).toBe(false);
    expect(Result.isSuccess(decode(project({ network: "base-mainnet", address: bad, decimals: 6 })))).toBe(false);
  }
});
