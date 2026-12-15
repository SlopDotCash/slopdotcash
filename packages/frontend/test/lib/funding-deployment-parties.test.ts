// spec/settlement/escrow.md, "A vault starts empty with an immutable network, asset, purpose, owner and fee recipient"
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { FundingProject } from "../../src/screens/funding/vault/project.schema.ts";

const decode = Schema.decodeUnknownResult(FundingProject);
const deployment = { network: "base-mainnet", vault: "0xvault", asset: "0xasset", owner: "0xowner" };
const project = (dep: unknown) => ({ id: "demo", slug: "demo", reward: { kind: "monthly-pool" }, escrow: { deployments: [dep] } });

it("reads a funding deployment whose optional parties are absent, null or named", () => {
  expect(Result.isSuccess(decode(project(deployment)))).toBe(true);
  for (const field of ["factory", "registrar", "feeRecipient", "programId", "projectPda"] as const) {
    expect(Result.isSuccess(decode(project({ ...deployment, [field]: null })))).toBe(true);
    expect(Result.isSuccess(decode(project({ ...deployment, [field]: "0xparty" })))).toBe(true);
  }
});

it("refuses a funding deployment with a blank or padded optional party", () => {
  for (const field of ["factory", "registrar", "feeRecipient", "programId", "projectPda"] as const) {
    for (const bad of ["", " ", " 0xparty", "0xparty ", 42]) {
      expect(Result.isSuccess(decode(project({ ...deployment, [field]: bad })))).toBe(false);
    }
  }
});
