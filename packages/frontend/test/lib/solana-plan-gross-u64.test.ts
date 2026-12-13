import { Schema } from "effect";
import { expect, it } from "vitest";
import { SolanaCommitmentPlan, SolanaFundingPlan } from "../../src/wallets/owner/ownerPlans.schema.ts";

const blockhash = "11111111111111111111111111111111";
const fundingOf = (gross: string) => ({ kind: "solanaFunding", operation: "deposit", gross, blockhash });
const commitmentOf = (gross: string) => ({ kind: "solanaCommitment", sourceDigest: "a".repeat(64), githubUserId: "1", gross, blockhash });

it('reads a Solana gross at the u64 maximum (spec/settlement/money.md, "Contract amounts stay inside the unsigned integer range of their network")', () => {
  expect(Schema.is(SolanaFundingPlan)(fundingOf("18446744073709551615"))).toBe(true);
  expect(Schema.is(SolanaCommitmentPlan)(commitmentOf("18446744073709551615"))).toBe(true);
});

it('refuses a Solana gross past the u64 maximum (spec/settlement/money.md, "Contract amounts stay inside the unsigned integer range of their network")', () => {
  expect(Schema.is(SolanaFundingPlan)(fundingOf("18446744073709551616"))).toBe(false);
  expect(Schema.is(SolanaCommitmentPlan)(commitmentOf("99999999999999999999"))).toBe(false);
});
