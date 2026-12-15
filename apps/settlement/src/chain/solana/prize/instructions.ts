// spec/contracts/solanaPrize.md, "Each stager writes its own list, and every staged entry has a positive actor and gross and a source above the one before"; spec/contracts/solanaPrize.md, "Anyone proposes its own staged list, with the split signer's attestation, as the split once the window has ended and at least 72 hours before the backstop"; spec/contracts/solanaPrize.md, "Anyone commits the proposed split once its 72-hour review has passed without an objection or a void, which reserves its whole total at once"; spec/contracts/solanaPrize.md, "Anyone commits each entry of a committed list once, with its proof, and the award's clock is its list's commit time"; spec/contracts/solanaPrize.md, "The identity authority binds a wallet that co-signed the binding, a replacement waits three days, and the owner cannot cancel an active binding before the payout deadline"; spec/contracts/solanaPrize.md, "Anyone pays a committed award to the wallet of its actor's payable binding, at the version the caller names"; spec/contracts/solanaPrize.md, "Anyone moves accrued fees to a token account the fee recipient owns"
import { type Address, ASSOCIATED_TOKEN_PROGRAM, SYSTEM_PROGRAM, TOKEN_PROGRAM } from "@repo/platform/chain/solanaWire";
import { type Bytes32, U64_MAX, isZero } from "../../evm/abi.ts";
import { concat, i64, i64le } from "../bytes.ts";
import { type Built, INSTRUCTIONS_SYSVAR, anchorData, bindingInstructions, built, meta, refused } from "../instructions.ts";
import { tokenAccountAddress } from "../pda.ts";
import type { Instruction } from "../transactions.ts";
import { type PrizeAddresses, prizeAddresses } from "./addresses.ts";
import { type PrizeEntry, bytes32Bytes, prizeEntryBytes, u32Bytes, u64Bytes } from "./tree.ts";

const inU64 = (value: bigint) => value >= 0n && value <= U64_MAX;
const inU32 = (value: number) => Number.isSafeInteger(value) && value >= 0 && value <= 0xffffffff;
const validEntry = (entry: PrizeEntry) => entry.actorId > 0n && entry.gross > 0n && inU64(entry.actorId) && inU64(entry.gross);
const vector = (items: ReadonlyArray<Uint8Array>) => concat(u32Bytes(items.length), ...items);

function call(at: PrizeAddresses, name: string, accounts: Instruction["accounts"], ...args: ReadonlyArray<Uint8Array>): Built<Instruction> {
  return built({ program: at.program, accounts, data: anchorData(name, ...args) });
}

/** @throws {never} */
export function openStaging(at: PrizeAddresses, args: { readonly stager: Address; readonly prize: Address }): Built<Instruction> {
  return call(at, "open_staging", [meta(args.stager, true, true), meta(args.prize, false), meta(at.staging(args.prize, args.stager), true), meta(SYSTEM_PROGRAM, false)]);
}

/** @throws {never} */
export function stageEntries(at: PrizeAddresses, args: { readonly stager: Address; readonly prize: Address; readonly entries: ReadonlyArray<PrizeEntry> }): Built<Instruction> {
  if (args.entries.length === 0 || args.entries.length > 500 || !args.entries.every(validEntry)) return refused("invalidEntries");
  return call(at, "stage_entries", [meta(args.stager, false, true), meta(at.staging(args.prize, args.stager), true)], vector(args.entries.map(prizeEntryBytes)));
}

/** @throws {never} */
export function closeStaging(at: PrizeAddresses, args: { readonly stager: Address; readonly prize: Address }): Built<Instruction> {
  return call(at, "close_staging", [meta(args.stager, true, true), meta(at.staging(args.prize, args.stager), true)]);
}

/** @throws {never} */
export function proposeSplit(at: PrizeAddresses, args: { readonly proposer: Address; readonly prize: Address }): Built<Instruction> {
  return call(at, "propose_split", [
    meta(args.proposer, true, true),
    meta(at.config(), false),
    meta(args.prize, false),
    meta(at.staging(args.prize, args.proposer), true),
    meta(at.split(args.prize), true),
    meta(INSTRUCTIONS_SYSVAR, false),
    meta(SYSTEM_PROGRAM, false),
  ]);
}

/** @throws {never} */
export function commitSplit(at: PrizeAddresses, args: { readonly prize: Address }): Built<Instruction> {
  return call(at, "commit_split", [meta(at.config(), false), meta(args.prize, true), meta(at.split(args.prize), true)]);
}

interface AwardLeaf {
  readonly payer: Address;
  readonly prize: Address;
  readonly entry: PrizeEntry;
  readonly index: number;
  readonly proof: ReadonlyArray<Bytes32>;
}

function leafArguments(leaf: AwardLeaf): Uint8Array {
  return concat(prizeEntryBytes(leaf.entry), u32Bytes(leaf.index), vector(leaf.proof.map(bytes32Bytes)));
}

function awardRefusal(leaf: AwardLeaf): Built<Instruction> | undefined {
  if (!validEntry(leaf.entry)) return refused("invalidEntries");
  return inU32(leaf.index) ? undefined : refused("invalidLeafPosition");
}

/** @throws {never} */
export function commitSplitAward(at: PrizeAddresses, args: AwardLeaf): Built<Instruction> {
  const { payer, prize, entry } = args;
  return awardRefusal(args) ?? call(at, "commit_split_award", [
    meta(payer, true, true),
    meta(at.config(), false),
    meta(prize, true),
    meta(at.split(prize), true),
    meta(at.award(prize, entry.sourceDigest), true),
    meta(SYSTEM_PROGRAM, false),
  ], leafArguments(args));
}

/** @throws {never} */
export function commitPickAward(at: PrizeAddresses, args: AwardLeaf & { readonly batch: number }): Built<Instruction> {
  const { payer, prize, entry, batch } = args;
  if (!inU32(batch)) return refused("outsideRange");
  return awardRefusal(args) ?? call(at, "commit_pick_award", [
    meta(payer, true, true),
    meta(at.config(), false),
    meta(prize, true),
    meta(at.batch(prize, batch), true),
    meta(at.award(prize, entry.sourceDigest), true),
    meta(SYSTEM_PROGRAM, false),
  ], u32Bytes(batch), leafArguments(args));
}

export interface PrizeBindingTerms {
  readonly identityAuthority: Address;
  readonly destination: Address;
  readonly prize: Address;
  readonly actorId: bigint;
  readonly expectedVersion: bigint;
  readonly claimDigest: Bytes32;
  readonly expiresAt: bigint;
}

/** @throws {never} */
export function prizeBindWallet(at: PrizeAddresses, terms: PrizeBindingTerms): Built<Instruction> {
  const { identityAuthority, destination, prize } = terms;
  if (terms.actorId === 0n || !inU64(terms.actorId) || isZero(terms.claimDigest) || destination === identityAuthority || destination === prize || destination === at.vault(prize))
    return refused("invalidIdentity");
  const expiresAt = i64(terms.expiresAt);
  if (!inU64(terms.expectedVersion) || expiresAt === undefined) return refused("outsideRange");
  return call(at, "bind_wallet", [
    meta(identityAuthority, true, true),
    meta(destination, false, true),
    meta(at.config(), false),
    meta(prize, false),
    meta(at.binding(prize, terms.actorId), true),
    meta(SYSTEM_PROGRAM, false),
  ], u64Bytes(terms.actorId), u64Bytes(terms.expectedVersion), bytes32Bytes(terms.claimDigest), i64le(expiresAt));
}

/** @throws {never} */
export function prizeBindingInstructions(at: PrizeAddresses, terms: PrizeBindingTerms): Built<ReadonlyArray<Instruction>> {
  const bind = prizeBindWallet(at, terms);
  return bind.kind === "built" ? built(bindingInstructions(bind.value)) : bind;
}

/** @throws {never} */
export function prizePay(at: PrizeAddresses, args: { readonly payer: Address; readonly prize: Address; readonly sourceDigest: Bytes32; readonly actorId: bigint; readonly mint: Address; readonly destination: Address; readonly tokenProgram?: Address; readonly expectedVersion: bigint }): Built<Instruction> {
  const { prize, mint, destination } = args;
  const tokenProgram = args.tokenProgram ?? TOKEN_PROGRAM;
  if (args.actorId === 0n || isZero(args.sourceDigest)) return refused("invalidIdentity");
  if (!inU64(args.actorId) || !inU64(args.expectedVersion) || args.expectedVersion === 0n) return refused("outsideRange");
  return call(at, "pay", [
    meta(args.payer, true, true),
    meta(at.config(), false),
    meta(prize, true),
    meta(at.award(prize, args.sourceDigest), true),
    meta(at.binding(prize, args.actorId), true),
    meta(mint, false),
    meta(at.vault(prize), true),
    meta(destination, false),
    meta(tokenAccountAddress(destination, mint, tokenProgram), true),
    meta(tokenProgram, false),
    meta(ASSOCIATED_TOKEN_PROGRAM, false),
    meta(SYSTEM_PROGRAM, false),
  ], u64Bytes(args.expectedVersion));
}

/** @throws {never} */
export function claimPrizeFees(at: PrizeAddresses, args: { readonly prize: Address; readonly mint: Address; readonly feeAccount: Address; readonly tokenProgram?: Address }): Built<Instruction> {
  return call(at, "claim_fees", [
    meta(at.config(), false),
    meta(args.prize, true),
    meta(args.mint, false),
    meta(at.vault(args.prize), true),
    meta(args.feeAccount, true),
    meta(args.tokenProgram ?? TOKEN_PROGRAM, false),
  ]);
}

const PRIZE_RULES = { split: 0, picks: 1 } as const;

/** @throws {never} */
export function createPrize(args: {
  readonly program: Address;
  readonly owner: Address;
  readonly prizeId: Bytes32;
  readonly mint: Address;
  readonly tokenProgram?: Address;
  readonly windowStart: bigint;
  readonly windowEnd: bigint;
  readonly payoutDeadline: bigint;
  readonly rule: keyof typeof PRIZE_RULES;
  readonly statedAmount: bigint;
}): Built<Instruction> {
  const at = prizeAddresses(args.program);
  const windowStart = i64(args.windowStart);
  const windowEnd = i64(args.windowEnd);
  const payoutDeadline = i64(args.payoutDeadline);
  if (windowStart === undefined || windowEnd === undefined || payoutDeadline === undefined || !inU64(args.statedAmount) || args.statedAmount === 0n || isZero(args.prizeId) || args.windowEnd <= args.windowStart || !Object.hasOwn(PRIZE_RULES, args.rule)) return refused("outsideRange");
  const prize = at.prize(args.owner, args.prizeId);
  return call(at, "create_prize", [
    meta(args.owner, true, true),
    meta(at.config(), false),
    meta(at.allowedMint(args.mint), false),
    meta(args.mint, false),
    meta(prize, true),
    meta(at.vault(prize), true),
    meta(args.tokenProgram ?? TOKEN_PROGRAM, false),
    meta(SYSTEM_PROGRAM, false),
  ], bytes32Bytes(args.prizeId), i64le(windowStart), i64le(windowEnd), i64le(payoutDeadline), Uint8Array.of(PRIZE_RULES[args.rule]), u64Bytes(args.statedAmount));
}

/** @throws {never} */
export function depositPrize(args: {
  readonly program: Address;
  readonly prize: Address;
  readonly depositor: Address;
  readonly mint: Address;
  readonly tokenProgram?: Address;
  readonly source?: Address;
  readonly amount: bigint;
}): Built<Instruction> {
  const at = prizeAddresses(args.program);
  const tokenProgram = args.tokenProgram ?? TOKEN_PROGRAM;
  if (!inU64(args.amount) || args.amount === 0n) return refused("outsideRange");
  return call(at, "deposit", [
    meta(args.depositor, false, true),
    meta(args.prize, true),
    meta(args.mint, false),
    meta(args.source ?? tokenAccountAddress(args.depositor, args.mint, tokenProgram), true),
    meta(at.vault(args.prize), true),
    meta(tokenProgram, false),
  ], u64Bytes(args.amount));
}

/** @throws {never} */
export function objectSplit(args: { readonly program: Address; readonly prize: Address; readonly owner: Address }): Built<Instruction> {
  const at = prizeAddresses(args.program);
  return call(at, "object_split", [meta(args.owner, false, true), meta(args.prize, true), meta(at.split(args.prize), true)]);
}

/** @throws {never} */
export function commitPicks(args: { readonly program: Address; readonly prize: Address; readonly owner: Address; readonly batch: number }): Built<Instruction> {
  const at = prizeAddresses(args.program);
  if (!inU32(args.batch)) return refused("outsideRange");
  return call(at, "commit_picks", [
    meta(args.owner, true, true),
    meta(at.config(), false),
    meta(args.prize, true),
    meta(at.staging(args.prize, args.owner), true),
    meta(at.batch(args.prize, args.batch), true),
    meta(INSTRUCTIONS_SYSVAR, false),
    meta(SYSTEM_PROGRAM, false),
  ], u32Bytes(args.batch));
}

/** @throws {never} */
export function withdrawUnused(args: {
  readonly program: Address;
  readonly prize: Address;
  readonly owner: Address;
  readonly mint: Address;
  readonly tokenProgram?: Address;
  readonly destination?: Address;
  readonly split?: boolean;
  readonly gross: bigint;
}): Built<Instruction> {
  const at = prizeAddresses(args.program);
  const tokenProgram = args.tokenProgram ?? TOKEN_PROGRAM;
  if (!inU64(args.gross) || args.gross === 0n) return refused("outsideRange");
  return call(at, "withdraw_unused", [
    meta(args.owner, false, true),
    meta(args.prize, true),
    meta(args.mint, false),
    meta(at.vault(args.prize), true),
    meta(args.destination ?? tokenAccountAddress(args.owner, args.mint, tokenProgram), true),
    meta(tokenProgram, false),
    meta(args.split === false ? at.program : at.split(args.prize), false),
  ], u64Bytes(args.gross));
}
