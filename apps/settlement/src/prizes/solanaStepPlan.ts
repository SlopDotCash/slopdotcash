// spec/settlement/prizePots.md, "Slop prepares one unsigned step and the page signs it only when its own rebuild is identical"; spec/settlement/prizePots.md, "Picks resume from the sponsor's staging account"
import { hexToBytes } from "@noble/hashes/utils.js";
import { type Address, address } from "@repo/platform/chain/solanaWire";
import type { Bytes32 } from "../chain/evm/abi.ts";
import { type Built, ed25519Verification, withComputeBudget } from "../chain/solana/instructions.ts";
import { prizeAddresses } from "../chain/solana/prize/addresses.ts";
import { closeStaging, commitPicks, createPrize, depositPrize, objectSplit, openStaging, stageEntries, withdrawUnused } from "../chain/solana/prize/instructions.ts";
import { prizePicksMessage } from "../chain/solana/prize/messages.ts";
import { type PrizeEntry, prizeFrontierRoot, prizeRoot } from "../chain/solana/prize/tree.ts";
import type { Instruction } from "../chain/solana/transactions.ts";
import { stagedPerStep } from "../../gen/settlement__prizePots.ts";

export { stagedPerStep };

export type PrizeSolanaStepName = "create" | "deposit" | "object" | "withdraw" | "picks-open" | "picks-stage" | "picks-commit" | "picks-restart";

export interface PrizeSolanaStepEntry {
  readonly actorId: string;
  readonly gross: string;
  readonly sourceDigest: string;
}

export interface PrizeSolanaStepAttestation {
  readonly signature: string;
  readonly root: string;
  readonly signer: string;
  readonly total: string;
  readonly count: string;
  readonly networkDomain: string;
}

export interface PrizeSolanaStepFacts {
  readonly program: string;
  readonly prize: string;
  readonly owner: string;
  readonly mint: string;
  readonly tokenProgram: string;
  readonly prizeId: string;
  readonly windowStart: string;
  readonly windowEnd: string;
  readonly payoutDeadline: string;
  readonly rule: "split" | "picks";
  readonly statedAmount: string;
  readonly amount?: string;
  readonly batch?: string;
  readonly offset?: string;
  readonly entries?: ReadonlyArray<PrizeSolanaStepEntry>;
  readonly attestation?: PrizeSolanaStepAttestation;
}

class Unbuildable extends Error {}

const wholePattern = /^(0|[1-9][0-9]*)$/u;
const signedPattern = /^-?(0|[1-9][0-9]*)$/u;
const bytes32Pattern = /^0x[0-9a-f]{64}$/u;
const signaturePattern = /^[0-9a-f]{128}$/u;

function key(text: string | undefined): Address {
  const parsed = text === undefined ? undefined : address(text);
  if (parsed === undefined || parsed !== text) throw new Unbuildable();
  return parsed;
}

function whole(text: string | undefined): bigint {
  if (text === undefined || !wholePattern.test(text)) throw new Unbuildable();
  return BigInt(text);
}

function signed(text: string): bigint {
  if (!signedPattern.test(text)) throw new Unbuildable();
  return BigInt(text);
}

function small(text: string | undefined): number {
  const value = Number(whole(text));
  if (!Number.isSafeInteger(value)) throw new Unbuildable();
  return value;
}

function positiveTotal(text: string | undefined): bigint {
  const value = whole(text);
  if (value === 0n) throw new Unbuildable();
  return value;
}

function word(text: string): Bytes32 {
  if (!bytes32Pattern.test(text)) throw new Unbuildable();
  return text as Bytes32;
}

function value<A>(made: Built<A>): A {
  if (made.kind === "refused") throw new Unbuildable();
  return made.value;
}

function picksCommit(plan: PrizeSolanaStepFacts, program: Address, prize: Address, payer: Address): ReadonlyArray<Instruction> {
  const attestation = plan.attestation;
  if (attestation === undefined || !signaturePattern.test(attestation.signature)) throw new Unbuildable();
  const batch = small(plan.batch);
  const message = prizePicksMessage({
    programId: program,
    prize,
    networkDomain: word(attestation.networkDomain),
    root: word(attestation.root),
    total: positiveTotal(attestation.total),
    count: small(attestation.count),
    batch,
  });
  return [ed25519Verification(key(attestation.signer), hexToBytes(attestation.signature), message), value(commitPicks({ program, prize, owner: payer, batch }))];
}

function stepBody(step: PrizeSolanaStepName, plan: PrizeSolanaStepFacts, payer: Address): ReadonlyArray<Instruction> {
  const program = key(plan.program);
  const prize = key(plan.prize);
  const mint = key(plan.mint);
  const tokenProgram = key(plan.tokenProgram);
  const at = prizeAddresses(program);
  switch (step) {
    case "create": {
      const owner = key(plan.owner);
      if (owner !== payer) throw new Unbuildable();
      return [value(createPrize({
        program, owner, mint, tokenProgram, prizeId: word(plan.prizeId),
        windowStart: signed(plan.windowStart), windowEnd: signed(plan.windowEnd), payoutDeadline: signed(plan.payoutDeadline),
        rule: plan.rule, statedAmount: whole(plan.statedAmount),
      }))];
    }
    case "deposit":
      return [value(depositPrize({ program, prize, depositor: payer, mint, tokenProgram, amount: whole(plan.amount) }))];
    case "object":
      return [value(objectSplit({ program, prize, owner: payer }))];
    case "withdraw":
      return [value(withdrawUnused({ program, prize, owner: payer, mint, tokenProgram, split: plan.rule === "split", gross: whole(plan.amount) }))];
    case "picks-open":
      return [value(openStaging(at, { stager: payer, prize }))];
    case "picks-stage": {
      if (plan.entries === undefined || plan.entries.length === 0 || plan.entries.length > stagedPerStep) throw new Unbuildable();
      const entries = plan.entries.map((entry) => ({ actorId: whole(entry.actorId), gross: whole(entry.gross), sourceDigest: word(entry.sourceDigest) }));
      return [value(stageEntries(at, { stager: payer, prize, entries }))];
    }
    case "picks-commit":
      return picksCommit(plan, program, prize, payer);
    case "picks-restart":
      return [value(closeStaging(at, { stager: payer, prize }))];
  }
}

/** @throws {never} */
export function stepInstructions(step: PrizeSolanaStepName, plan: PrizeSolanaStepFacts, payer: string): ReadonlyArray<Instruction> | undefined {
  try {
    return withComputeBudget(stepBody(step, plan, key(payer)));
  } catch (error) {
    if (error instanceof Unbuildable || error instanceof RangeError) return undefined;
    throw error;
  }
}

/** @throws {never} */
export function stagedPrefix(entries: ReadonlyArray<PrizeEntry>, staging: { readonly count: number; readonly total: bigint; readonly frontier: ReadonlyArray<Bytes32> }): boolean {
  if (staging.count > entries.length) return false;
  if (staging.count === 0) return staging.total === 0n;
  const head = entries.slice(0, staging.count);
  try {
    return head.reduce((sum, entry) => sum + entry.gross, 0n) === staging.total && prizeFrontierRoot(staging.frontier, staging.count) === prizeRoot(head);
  } catch (error) {
    if (error instanceof RangeError) return false;
    throw error;
  }
}
