// spec/fees/submissionFeeSends.md, "A Solana configuration error fails only the Solana ledger and never stops the EVM ledgers"
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { feeNetworks } from "../gen/backend__submissionFeeTerms.ts";
import { depositPass } from "../src/submissionFee/run.vibe";

describe("depositPass", () => {
  it("an invalid Solana submission-fee mode is not reported as live", async () => {
    const run = await Effect.runPromise(depositPass({ SUBMISSION_FEE_MODE: "off", SUBMISSION_FEE_SOLANA_MODE: "OFF" }, feeNetworks) as Effect.Effect<unknown, unknown, never>);
    expect(run).toMatchObject({ status: "ran", mode: "off" });
    expect(run).not.toHaveProperty("solanaMode");
  });
  it("both modes off is still off", async () => {
    const run = await Effect.runPromise(depositPass({ SUBMISSION_FEE_MODE: "off", SUBMISSION_FEE_SOLANA_MODE: "off" }, feeNetworks) as Effect.Effect<unknown, unknown, never>);
    expect(run).toEqual({ status: "off" });
  });
});
