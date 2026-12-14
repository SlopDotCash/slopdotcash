// spec/settlement/prizePots.md, "Slop prepares one unsigned step and the page signs it only when its own rebuild is identical"; spec/settlement/prizePots.md, "Picks resume from the sponsor's staging account"
import { reviewedSolanaPrizeProgram } from "@repo/platform/chain/reviewed";
import { TOKEN_PROGRAM, type Address, address } from "@repo/platform/chain/solanaWire";
import type { Bytes32 } from "@repo/settlement/chain/evm/abi";
import { prizeAddresses } from "@repo/settlement/chain/solana/prize/addresses";
import { pickSourceDigestSolana } from "@repo/settlement/chain/solana/prize/tree";
import type { PrizePot, PrizeSolanaAttestation, PrizeSolanaStep } from "@repo/settlement/client";
import { type PrizeSolanaStepFacts, type PrizeSolanaStepName, stagedPerStep, stepInstructions } from "@repo/settlement/prizes/solanaStepPlan";
import { type ReviewedWire, wireMatches } from "../owner/solanaPlans.ts";

export type PrizeSolanaAction = "create" | "deposit" | "object" | "withdraw" | "picks";

export interface ExpectedStep {
  readonly pot: PrizePot;
  readonly action: PrizeSolanaAction;
  readonly amount?: bigint;
  readonly batch?: number;
  readonly wallet: string;
  readonly list?: PrizeSolanaAttestation;
}

const stepsOf: Readonly<Record<PrizeSolanaAction, ReadonlyArray<PrizeSolanaStepName>>> = {
  create: ["create"],
  deposit: ["deposit"],
  object: ["object"],
  withdraw: ["withdraw"],
  picks: ["picks-open", "picks-stage", "picks-commit", "picks-restart"],
};

const ownerActions: ReadonlySet<PrizeSolanaAction> = new Set(["object", "withdraw", "picks"]);
const offsetPattern = /^(0|[1-9][0-9]*)$/u;

/** @throws {never} */
function deployedProgram(pot: PrizePot): string | undefined {
  const programId = pot.deployment?.programId;
  return typeof programId === "string" ? programId : undefined;
}

/** @throws {never} */
function expectedPrize(pot: PrizePot, action: PrizeSolanaAction, program: Address, wallet: Address): string | undefined {
  if (action !== "create") return pot.status === "registered" ? pot.vault : undefined;
  if (pot.status !== "draft") return undefined;
  try {
    return prizeAddresses(program).prize(wallet, pot.prizeId as Bytes32);
  } catch (error) {
    if (error instanceof RangeError || error instanceof TypeError) return undefined;
    throw error;
  }
}

/** @throws {never} */
function recordMatches(plan: PrizeSolanaStepFacts, pot: PrizePot): boolean {
  return plan.prizeId === pot.prizeId && plan.mint === pot.token && plan.tokenProgram === TOKEN_PROGRAM
    && plan.windowStart === String(pot.windowStart) && plan.windowEnd === String(pot.windowEnd) && plan.payoutDeadline === String(pot.payoutDeadline)
    && plan.rule === pot.rule && plan.statedAmount === pot.statedAmount;
}

/** @throws {never} */
function picksMatch(step: PrizeSolanaStepName, plan: PrizeSolanaStepFacts, expected: ExpectedStep, networkDomain: string): boolean {
  if (expected.batch === undefined || plan.batch !== String(expected.batch)) return false;
  if (step === "picks-open" || step === "picks-restart") return true;
  const list = expected.list;
  if (list?.kind !== "picks" || list.sequence !== expected.batch || list.entries.length !== list.count) return false;
  if (step === "picks-stage") {
    if (plan.offset === undefined || !offsetPattern.test(plan.offset)) return false;
    const offset = Number(plan.offset);
    const wanted = list.entries.slice(offset, offset + stagedPerStep);
    const given = plan.entries ?? [];
    return wanted.length > 0 && given.length === wanted.length
      && given.every((entry, at) => entry.actorId === wanted[at].actorId && entry.gross === wanted[at].gross && entry.sourceDigest === wanted[at].sourceDigest);
  }
  const attestation = plan.attestation;
  return attestation !== undefined && attestation.root === list.root && attestation.total === list.total && attestation.count === String(list.count)
    && attestation.signer === list.signer && attestation.signature === list.attestation && attestation.networkDomain === `0x${networkDomain}`;
}

/** @throws {never} */
function amountAsked(asked: bigint | undefined, planned: string | undefined): boolean {
  return asked !== undefined && asked > 0n && planned === asked.toString();
}

/** @throws {never} */
export function reviewedStep(prepared: PrizeSolanaStep, expected: ExpectedStep): ReviewedWire | undefined {
  const { pot, action } = expected;
  const reviewed = reviewedSolanaPrizeProgram(pot.network);
  const wallet = address(expected.wallet);
  const program = reviewed === undefined ? undefined : address(reviewed.programId);
  if (reviewed === undefined || wallet === undefined || program === undefined || prepared.payer !== wallet) return undefined;
  const plan = prepared.plan;
  const step = prepared.step;
  if (!stepsOf[action].includes(step) || plan.program !== program) return undefined;
  const deployed = deployedProgram(pot);
  if (action !== "create" && deployed !== undefined && deployed !== program) return undefined;
  if (plan.prize !== expectedPrize(pot, action, program, wallet) || !recordMatches(plan, pot)) return undefined;
  const owner = action === "create" ? wallet : pot.owner;
  if (owner === undefined || plan.owner !== owner || (ownerActions.has(action) && wallet !== owner)) return undefined;
  if ((action === "deposit" || action === "withdraw") && !amountAsked(expected.amount, plan.amount)) return undefined;
  if (action === "picks" && !picksMatch(step, plan, expected, reviewed.networkDomain)) return undefined;
  const instructions = stepInstructions(step, plan, wallet);
  return instructions === undefined ? undefined : wireMatches(prepared, instructions);
}

/** @throws {never} */
export function stepKey(prepared: PrizeSolanaStep): string {
  return `${prepared.step}:${prepared.plan.offset ?? ""}`;
}

const stepRefusals: Readonly<Record<string, string>> = {
  prizes_not_open: "Prizes are not open on this network yet.",
  already_created: "This prize has already been created. Reload the page.",
  window_ended: "The prize window has ended.",
  not_registered: "This prize has no vault yet.",
  not_owner: "Connect the wallet that created this prize.",
  locked: "The prize's money is still locked. Unused money can be withdrawn only after the payout deadline.",
  nothing_to_object: "There is no proposed split to object to.",
  no_signed_list: "Slop has not signed this batch of picks yet.",
  not_sponsor: "Only the sponsor of this prize can take this step.",
  invalid_step: "This prize step is not valid. Reload the page and try again.",
  chain_unavailable: "The chain could not be read. Try again.",
  too_many_requests: "Too many deposit attempts from your network. Wait a few minutes and try again.",
  creation_wallet: "Use a Solana wallet registered to your account in Settings, then create the prize again.",
};

/** @throws {never} */
export function stepRefusedText(code: string, message: string): string {
  return (Object.hasOwn(stepRefusals, code) ? stepRefusals[code] : undefined) ?? (message === "" ? "This prize step could not be prepared. Try again." : message);
}

/** @throws {never} */
export function signedPickDigests(pot: PrizePot, list: PrizeSolanaAttestation): boolean {
  const prize = address(pot.vault ?? "");
  if (prize === undefined || list.kind !== "picks" || list.entries.length === 0 || list.entries.length !== list.count) return false;
  try {
    const total = list.entries.reduce((sum, entry) => sum + BigInt(entry.gross), 0n);
    return total === BigInt(list.total) && list.entries.every((entry) => entry.sourceDigest === pickSourceDigestSolana(prize, list.sequence, BigInt(entry.actorId)));
  } catch (error) {
    if (error instanceof RangeError || error instanceof SyntaxError || error instanceof TypeError) return false;
    throw error;
  }
}
