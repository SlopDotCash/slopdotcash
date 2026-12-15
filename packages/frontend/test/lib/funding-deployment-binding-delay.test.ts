// spec/settlement/escrow.md, "A vault starts empty with an immutable network, asset, purpose, owner and fee recipient"
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { FundingProject } from "../../src/screens/funding/vault/project.schema.ts";

const decode = Schema.decodeUnknownResult(FundingProject);
const deployment = { network: "base-mainnet", vault: "0x5e1f0000000000000000000000000000000000aa", asset: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", owner: "0x00000000000000000000000000000000000000bb" };
const project = (bindingDelaySeconds: unknown) => ({ id: "demo", slug: "demo", reward: { kind: "monthly-pool" }, escrow: { deployments: [{ ...deployment, bindingDelaySeconds }] } });

it("reads a funding project whose binding delay is whole seconds", () => {
  for (const value of [null, "0", "1", "604800", "2592000"]) expect(Result.isSuccess(decode(project(value)))).toBe(true);
});

it("refuses a funding project whose binding delay is no whole number of seconds", () => {
  for (const value of ["", "-1", "01", "1.5", " 0", "0 ", "0x10", "+5", "1e3", "soon"])
    expect(Result.isSuccess(decode(project(value)))).toBe(false);
});
