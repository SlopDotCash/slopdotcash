import { Schema } from "effect";
import { expect, it } from "vitest";
import { SolanaCommitmentPlan } from "../../src/wallets/owner/ownerPlans.schema.ts";

const planOf = (githubUserId: string) => ({ kind: "solanaCommitment", sourceDigest: "a".repeat(64), githubUserId, gross: "100", blockhash: "11111111111111111111111111111111" });

it('reads a Solana commitment GitHub user id at the u64 maximum (spec/settlement/money.md, "Contract amounts stay inside the unsigned integer range of their network")', () => {
  expect(Schema.is(SolanaCommitmentPlan)(planOf("18446744073709551615"))).toBe(true);
});

it('refuses a Solana commitment GitHub user id past the u64 maximum (spec/settlement/money.md, "Contract amounts stay inside the unsigned integer range of their network")', () => {
  expect(Schema.is(SolanaCommitmentPlan)(planOf("18446744073709551616"))).toBe(false);
  expect(Schema.is(SolanaCommitmentPlan)(planOf("abc"))).toBe(false);
});
