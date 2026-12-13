// spec/settlement/prizePots.md, "Slop prepares one unsigned step and the page signs it only when its own rebuild is identical"; spec/settlement/prizePots.md, "Picks resume from the sponsor's staging account"
import { REVIEWED_SOLANA_PRIZE_PROGRAMS, type ReviewedSolanaPrizeProgram } from "@repo/platform/chain/reviewed";
import { type Address, type Blockhash, TOKEN_PROGRAM, base58Encode, base64Decode, base64Encode } from "@repo/platform/chain/solanaWire";
import type { Bytes32 } from "@repo/settlement/chain/evm/abi";
import { prizeAddresses } from "@repo/settlement/chain/solana/prize/addresses";
import { compileLegacy, type Instruction, unsignedTransaction } from "@repo/settlement/chain/solana/transactions";
import type { PrizePot, PrizeSolanaAttestation, PrizeSolanaStep } from "@repo/settlement/client";
import { prizeTokensOf } from "@repo/settlement/kernels/prizeTokens";
import { type PrizeSolanaStepFacts, type PrizeSolanaStepName, stepInstructions } from "@repo/settlement/prizes/solanaStepPlan";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type ExpectedStep, reviewedStep } from "../src/wallets/prize/solanaPrizePlan.ts";

const prepares = 'spec/settlement/prizePots.md, "Slop prepares one unsigned step and the page signs it only when its own rebuild is identical"';
const resumes = 'spec/settlement/prizePots.md, "Picks resume from the sponsor\'s staging account"';

const key = (fill: number) => base58Encode(new Uint8Array(32).fill(fill)) as Address;
const program = key(7);
const otherProgram = key(8);
const sponsor = key(21);
const stranger = key(22);
const signer = key(23);
const blockhash = key(30) as unknown as Blockhash;
const mint = prizeTokensOf("solana-mainnet")[0].address;
const prizeId = `0x${"5".repeat(64)}` as Bytes32;
const prize = prizeAddresses(program).prize(sponsor, prizeId);
const domain = "9".repeat(64);

const review: ReviewedSolanaPrizeProgram = {
  network: "solana-mainnet", sourceCommit: "0".repeat(40), programId: program, codeSha256: "0".repeat(64), registrar: key(40), identityAuthority: key(41),
  splitSigner: signer, feeRecipient: key(42), networkDomain: domain, bindingDelaySeconds: 0n,
};
const reviewed = REVIEWED_SOLANA_PRIZE_PROGRAMS as ReviewedSolanaPrizeProgram[];

beforeAll(() => {
  reviewed.unshift(review);
});

afterAll(() => {
  reviewed.splice(reviewed.indexOf(review), 1);
});

const pot = (fields: Partial<PrizePot> = {}): PrizePot => ({
  id: "pz_sol", title: "Fix the parser", description: "Prize for parser work in the window.", sponsor: { login: "octo", githubId: "1" },
  repositories: [], network: "solana-mainnet", token: mint, rule: "picks", statedAmount: "100000000", windowStart: 1_800_000_000, windowEnd: 1_800_600_000,
  payoutDeadline: 1_801_800_000, prizeId, status: "registered", vault: prize, owner: sponsor, deployment: { programId: program }, ...fields,
});
const draft = pot({ status: "draft", vault: undefined, owner: undefined, deployment: undefined });

const digest = (n: number) => `0x${n.toString(16).padStart(64, "0")}`;
const listEntries = Array.from({ length: 20 }, (_, at) => ({ actorId: String(100 + at), gross: "1000000", sourceDigest: digest(at + 1) }));
const list: PrizeSolanaAttestation = {
  kind: "picks", sequence: 1, entries: listEntries, total: "20000000", count: 20, root: `0x${"ab".repeat(32)}`, attestation: "cd".repeat(64), signer,
};

const base = (owner: string, fields: Partial<PrizeSolanaStepFacts> = {}): PrizeSolanaStepFacts => ({
  program, prize, owner, mint, tokenProgram: TOKEN_PROGRAM, prizeId, windowStart: "1800000000", windowEnd: "1800600000", payoutDeadline: "1801800000",
  rule: "picks", statedAmount: "100000000", ...fields,
});
const attestation = { signature: list.attestation, root: list.root, signer, total: list.total, count: "20", networkDomain: `0x${domain}` };
const stageFacts = (offset: number) => ({ batch: "1", offset: String(offset), entries: listEntries.slice(offset, offset + 15) });

function wireOf(payer: Address, instructions: ReadonlyArray<Instruction>): string {
  const compiled = compileLegacy({ payer, blockhash, instructions });
  if (compiled.kind !== "compiled") throw new Error("not compiled");
  const wire = unsignedTransaction(compiled.message);
  if (wire === undefined) throw new Error("no wire");
  return base64Encode(wire);
}

function answer(step: PrizeSolanaStepName, plan: PrizeSolanaStepFacts, payer: Address = sponsor, extra: ReadonlyArray<Instruction> = []): PrizeSolanaStep {
  const instructions = stepInstructions(step, plan, payer);
  if (instructions === undefined) throw new Error(`no instructions for ${step}`);
  return { payer, blockhash, transaction: wireOf(payer, [...instructions, ...extra]), step, plan };
}

interface Case {
  readonly name: string;
  readonly prepared: PrizeSolanaStep;
  readonly expected: ExpectedStep;
}

const valid: ReadonlyArray<Case> = [
  { name: "create", prepared: answer("create", base(sponsor)), expected: { pot: draft, action: "create", wallet: sponsor } },
  { name: "deposit", prepared: answer("deposit", base(stranger, { owner: sponsor, amount: "5000000" }), stranger), expected: { pot: pot(), action: "deposit", amount: 5_000_000n, wallet: stranger } },
  { name: "object", prepared: answer("object", base(sponsor, { rule: "split" })), expected: { pot: pot({ rule: "split" }), action: "object", wallet: sponsor } },
  { name: "withdraw", prepared: answer("withdraw", base(sponsor, { amount: "25000000" })), expected: { pot: pot(), action: "withdraw", amount: 25_000_000n, wallet: sponsor } },
  { name: "picks-open", prepared: answer("picks-open", base(sponsor, { batch: "1" })), expected: { pot: pot(), action: "picks", batch: 1, wallet: sponsor, list } },
  { name: "picks-stage at 0", prepared: answer("picks-stage", base(sponsor, stageFacts(0))), expected: { pot: pot(), action: "picks", batch: 1, wallet: sponsor, list } },
  { name: "picks-stage at 15", prepared: answer("picks-stage", base(sponsor, stageFacts(15))), expected: { pot: pot(), action: "picks", batch: 1, wallet: sponsor, list } },
  { name: "picks-commit", prepared: answer("picks-commit", base(sponsor, { batch: "1", attestation })), expected: { pot: pot(), action: "picks", batch: 1, wallet: sponsor, list } },
  { name: "picks-restart", prepared: answer("picks-restart", base(sponsor, { batch: "1" })), expected: { pot: pot(), action: "picks", batch: 1, wallet: sponsor, list } },
];

const [createCase, depositCase, objectCase, withdrawCase, , stageCase, , commitCase] = valid;
const replan = (from: Case, plan: Partial<PrizeSolanaStepFacts>, payer: Address = from.prepared.payer as Address): PrizeSolanaStep =>
  answer(from.prepared.step, { ...from.prepared.plan, ...plan }, payer);
const withExpected = (from: Case, expected: Partial<ExpectedStep>): Case => ({ ...from, expected: { ...from.expected, ...expected } });

const differing: ReadonlyArray<Case> = [
  { name: "another prize address", prepared: replan(withdrawCase, { prize: prizeAddresses(program).prize(stranger, prizeId) }), expected: withdrawCase.expected },
  { name: "another amount than asked", prepared: replan(depositCase, { amount: "5000001" }), expected: depositCase.expected },
  { name: "an appended instruction", prepared: answer("object", objectCase.prepared.plan, sponsor, [{ program, accounts: [], data: new Uint8Array([1]) }]), expected: objectCase.expected },
  { name: "a deposit with no asked amount", prepared: depositCase.prepared, expected: { ...depositCase.expected, amount: undefined } },
  { name: "a deposit with a zero asked amount", prepared: replan(depositCase, { amount: "0" }), expected: { ...depositCase.expected, amount: 0n } },
  { name: "a withdrawal with no asked amount", prepared: withdrawCase.prepared, expected: { ...withdrawCase.expected, amount: undefined } },
  { name: "a withdrawal with a zero asked amount", prepared: replan(withdrawCase, { amount: "0" }), expected: { ...withdrawCase.expected, amount: 0n } },
  { name: "a payer that is not the connected wallet", prepared: replan(depositCase, {}, sponsor), expected: depositCase.expected },
  { name: "a prize id that is not the pot's", prepared: replan(createCase, { prizeId: `0x${"6".repeat(64)}`, prize: prizeAddresses(program).prize(sponsor, `0x${"6".repeat(64)}` as Bytes32) }), expected: createCase.expected },
  { ...withExpected(withdrawCase, { pot: pot({ deployment: { programId: otherProgram } }) }), name: "a program that is not the pot deployment's" },
  { name: "a program that is not the reviewed program", prepared: replan(createCase, { program: otherProgram, prize: prizeAddresses(otherProgram).prize(sponsor, prizeId) }), expected: createCase.expected },
  { name: "a created prize address not derived from the wallet", prepared: replan(createCase, { prize: prize === key(50) ? key(51) : key(50) }), expected: createCase.expected },
  { name: "another mint", prepared: replan(depositCase, { mint: key(60) }), expected: depositCase.expected },
  { name: "another token program", prepared: replan(depositCase, { tokenProgram: key(61) }), expected: depositCase.expected },
  { name: "another window start", prepared: replan(createCase, { windowStart: "1800000001" }), expected: createCase.expected },
  { name: "another window end", prepared: replan(createCase, { windowEnd: "1800600001" }), expected: createCase.expected },
  { name: "another payout deadline", prepared: replan(createCase, { payoutDeadline: "1801800001" }), expected: createCase.expected },
  { name: "another rule", prepared: replan(createCase, { rule: "split" }), expected: createCase.expected },
  { name: "another stated amount", prepared: replan(createCase, { statedAmount: "100000001" }), expected: createCase.expected },
  { name: "an owner that is not the pot's", prepared: replan(depositCase, { owner: stranger }), expected: depositCase.expected },
  { name: "an owner step from a wallet that is not the pot's owner", prepared: replan(withdrawCase, { owner: stranger }, stranger), expected: { ...withdrawCase.expected, pot: pot({ owner: sponsor }), wallet: stranger } },
  { name: "a step the asked action cannot produce", prepared: replan(withdrawCase, {}), expected: { ...withdrawCase.expected, action: "deposit" } },
  { name: "another batch than asked", prepared: replan(stageCase, { batch: "2" }), expected: stageCase.expected },
  { name: "staged entries that are not the signed list's", prepared: replan(stageCase, { entries: listEntries.slice(1, 16) }), expected: stageCase.expected },
  { name: "another attestation root", prepared: replan(commitCase, { attestation: { ...attestation, root: `0x${"ef".repeat(32)}` } }), expected: commitCase.expected },
  { name: "another attestation total", prepared: replan(commitCase, { attestation: { ...attestation, total: "20000001" } }), expected: commitCase.expected },
  { name: "another attestation count", prepared: replan(commitCase, { attestation: { ...attestation, count: "19" } }), expected: commitCase.expected },
  { name: "another attestation signer", prepared: replan(commitCase, { attestation: { ...attestation, signer: key(70) } }), expected: commitCase.expected },
  { name: "another attestation signature", prepared: replan(commitCase, { attestation: { ...attestation, signature: "ce".repeat(64) } }), expected: commitCase.expected },
  { name: "another network domain", prepared: replan(commitCase, { attestation: { ...attestation, networkDomain: `0x${"8".repeat(64)}` } }), expected: commitCase.expected },
];

describe("The page signs a Solana prize step only when the prepared bytes are its own rebuild of this prize", () => {
  for (const each of valid) {
    it(`accepts a prepared ${each.name} step (${each.name.startsWith("picks") ? resumes : prepares})`, () => {
      const result = reviewedStep(each.prepared, each.expected);
      expect(result?.wire).toStrictEqual(base64Decode(each.prepared.transaction));
    });
  }

  it(`a prepared wire that differs is refused before the prompt (${prepares})`, () => {
    const tampered = { ...withdrawCase.prepared, transaction: objectCase.prepared.transaction };
    expect(reviewedStep(tampered, withdrawCase.expected)).toBeUndefined();
  });

  for (const each of differing) {
    it(`refuses ${each.name} before the prompt (${each.name.includes("attestation") || each.name.includes("staged") || each.name.includes("batch") || each.name.includes("network domain") ? resumes : prepares})`, () => {
      expect(reviewedStep(each.prepared, each.expected)).toBeUndefined();
    });
  }

  it(`refuses every step while no Solana prize program is reviewed (${prepares})`, () => {
    reviewed.splice(reviewed.indexOf(review), 1);
    try {
      expect(valid.map((each) => reviewedStep(each.prepared, each.expected))).toStrictEqual(valid.map(() => undefined));
    } finally {
      reviewed.unshift(review);
    }
  });
});
