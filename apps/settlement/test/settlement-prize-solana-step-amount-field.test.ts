import { expect, it } from "vitest";
import { type PrizeSolanaStepFacts, stepInstructions } from "../src/prizes/solanaStepPlan.ts";

const payer = "So11111111111111111111111111111111111111112";
const planOf = (fields: Partial<PrizeSolanaStepFacts> = {}): PrizeSolanaStepFacts => ({
  program: "11111111111111111111111111111111",
  prize: "11111111111111111111111111111111",
  owner: payer,
  mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  tokenProgram: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
  prizeId: `0x${"5".repeat(64)}`,
  windowStart: "1800000000",
  windowEnd: "1800600000",
  payoutDeadline: "1801800000",
  rule: "picks",
  statedAmount: "100000000",
  ...fields,
});
const attestation = {
  signature: "a".repeat(128),
  root: `0x${"6".repeat(64)}`,
  signer: payer,
  total: "100",
  count: "2",
  networkDomain: `0x${"7".repeat(64)}`,
};

it('builds a Solana prize deposit carrying its amount (spec/settlement/prizePots.md, \"Slop prepares one unsigned step and the page signs it only when its own rebuild is identical\")', () => {
  expect(stepInstructions("deposit", planOf({ amount: "5000000" }), payer)).toBeDefined();
  expect(stepInstructions("object", planOf({ rule: "split" }), payer)).toBeDefined();
});

it('refuses a Solana prize step carrying an amount it does not move (spec/settlement/prizePots.md, \"Slop prepares one unsigned step and the page signs it only when its own rebuild is identical\")', () => {
  expect(stepInstructions("object", planOf({ rule: "split", amount: "5000000" }), payer)).toBeUndefined();
  expect(stepInstructions("create", planOf({ amount: "5000000" }), payer)).toBeUndefined();
});
