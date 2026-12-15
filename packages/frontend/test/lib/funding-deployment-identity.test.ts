// spec/settlement/escrow.md, "A vault starts empty with an immutable network, asset, purpose, owner and fee recipient"
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { FundingProject } from "../../src/screens/funding/vault/project.schema.ts";

const decode = Schema.decodeUnknownResult(FundingProject);
const deployment = { network: "base-mainnet", vault: "0xvault", asset: "0xasset", owner: "0xowner" };
const project = (dep: unknown) => ({ id: "demo", slug: "demo", reward: { kind: "monthly-pool" }, escrow: { deployments: [dep] } });

it("reads a funding deployment that names its network, vault, asset and owner", () => {
  expect(Result.isSuccess(decode(project(deployment)))).toBe(true);
});

it("refuses a funding deployment with a blank or padded network, vault, asset or owner", () => {
  for (const field of ["network", "vault", "asset", "owner"] as const) {
    for (const bad of ["", " ", " base-mainnet", "base-mainnet ", 42, null]) {
      expect(Result.isSuccess(decode(project({ ...deployment, [field]: bad })))).toBe(false);
    }
  }
});
