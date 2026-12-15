// spec/settlement/escrow.md, "A vault starts empty with an immutable network, asset, purpose, owner and fee recipient"
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { FundingProject } from "../../src/screens/funding/vault/project.schema.ts";

const decode = Schema.decodeUnknownResult(FundingProject);
const deployment = { network: "base-mainnet", vault: "0x5e1f0000000000000000000000000000000000aa", asset: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", owner: "0x00000000000000000000000000000000000000bb" };
const project = (extra: object) => ({ id: "demo", slug: "demo", reward: { kind: "monthly-pool" }, escrow: { deployments: [{ ...deployment, ...extra }] } });
const digest = "acbf80a759a3ee33794e0fc51d4cd5cddaa72a040da2849555761044550084e3";

it("reads a funding project whose deployment code digests are sha256 digests", () => {
  for (const extra of [{}, { codeSha256: null }, { codeSha256: digest }, { factoryCodeSha256: digest }, { codeSha256: digest, factoryCodeSha256: null }])
    expect(Result.isSuccess(decode(project(extra)))).toBe(true);
});

it("refuses a funding project whose deployment code digest is no sha256 digest", () => {
  const bad = ["", "yes", digest.toUpperCase(), digest.slice(1), `${digest}0`, `0x${digest}`, "g".repeat(64), "a".repeat(40)];
  for (const field of ["codeSha256", "factoryCodeSha256"])
    for (const value of bad) expect(Result.isSuccess(decode(project({ [field]: value })))).toBe(false);
});
