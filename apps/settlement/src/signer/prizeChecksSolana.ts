// spec/settlement/prizeSigner.md, "Only the live split signer signs, and never with the identity authority's key"; spec/settlement/prizeSigner.md, "A list is signed only after the window ends, for the next round or batch, while the contract can still take it"; spec/settlement/prizeSigner.md, "Every entry names a positive actor and amount, no team or excluded account and no used source, within the free balance"
import { ed25519 } from "@noble/curves/ed25519.js";
import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";
import { type Address, addressOf } from "@repo/platform/chain/solanaWire";
import { TEAM_GITHUB_IDS } from "@repo/platform/team";
import { type Bytes32, U64_MAX } from "../chain/evm/abi.ts";
import type { PrizeSplitState } from "../chain/evm/prizeState.ts";
import { wholeAmount } from "../chain/evm/prizeState.ts";
import type { PrizeAward } from "../chain/evm/prizeTypedData.ts";
import type { SplitAccount } from "../chain/solana/prize/accounts.ts";
import { prizePicksMessage, prizeSplitMessage } from "../chain/solana/prize/messages.ts";
import { type PrizeEntry, prizeRoot } from "../chain/solana/prize/tree.ts";
import { type PrizeListRow, type PrizeRefusal, type PrizeTimingView, refused } from "./prizeChecks.ts";

const SOLANA_SPLIT_MAX = 500;

export interface SolanaPrizeView extends PrizeTimingView {
  readonly programId: Address;
  readonly prize: Address;
  readonly networkDomain: Bytes32;
  readonly free: bigint;
  readonly lastPickSource: Bytes32;
}

export interface SolanaListPlan {
  readonly root: Bytes32;
  readonly message: Uint8Array;
  readonly digest: string;
}

export type SolanaEntries = { readonly kind: "refused"; readonly reason: PrizeRefusal } | { readonly kind: "entries"; readonly entries: ReadonlyArray<PrizeEntry> };

export type SolanaDecision = { readonly kind: "refused"; readonly reason: PrizeRefusal } | { readonly kind: "sign"; readonly plan: SolanaListPlan };

export interface SplitSignerKey {
  readonly address: Address;
  readonly attest: (message: Uint8Array) => string | undefined;
}

/** @throws {never} */
export function solanaSplitState(split: SplitAccount | undefined): PrizeSplitState {
  if (split === undefined) return { round: 0, proposedAt: 0n, chunks: 0, objected: false, committed: false, committedChunks: 0, voided: false };
  return { round: split.round, proposedAt: split.proposedAt, chunks: 1, objected: split.objected, committed: split.committed, committedChunks: split.committed ? 1 : 0, voided: split.voided };
}

/** @throws {never} */
export function solanaEntries(row: PrizeListRow, view: SolanaPrizeView, awards: ReadonlyArray<PrizeAward>, excluded: ReadonlyArray<bigint>): SolanaEntries {
  const entries = awards.map((award) => ({ actorId: award.actorId, gross: award.gross, sourceDigest: award.sourceDigest.toLowerCase() as Bytes32 }));
  const first = entries[0];
  if (row.kind === "picks" && (first === undefined || first.sourceDigest <= view.lastPickSource)) return refused("bad_entries");
  const barred = new Set([...TEAM_GITHUB_IDS.map((id) => wholeAmount(id, U64_MAX)), ...excluded]);
  if (entries.some((entry) => barred.has(entry.actorId))) return refused("excluded_actor");
  if (new Set(entries.map((entry) => entry.actorId)).size !== entries.length) return refused("bad_entries");
  if (entries.length > SOLANA_SPLIT_MAX || entries.some((entry, index) => entry.gross > U64_MAX || (index > 0 && entry.sourceDigest <= (entries[index - 1]?.sourceDigest ?? entry.sourceDigest)))) return refused("bad_entries");
  return { kind: "entries", entries };
}

/** @throws {never} */
export function solanaDecision(row: PrizeListRow, view: SolanaPrizeView, entries: ReadonlyArray<PrizeEntry>, used: ReadonlySet<Bytes32>): SolanaDecision {
  if (entries.some((entry) => used.has(entry.sourceDigest))) return refused("source_used");
  const total = entries.reduce((sum, entry) => sum + entry.gross, 0n);
  if (total > U64_MAX || wholeAmount(row.total, U64_MAX) !== total || row.count !== entries.length) return refused("bad_entries");
  if (total > view.free) return refused("over_balance");
  try {
    const root = prizeRoot(entries);
    const fields = { programId: view.programId, prize: view.prize, networkDomain: view.networkDomain, root, total, count: entries.length };
    const message = row.kind === "split" ? prizeSplitMessage({ ...fields, round: row.sequence }) : prizePicksMessage({ ...fields, batch: row.sequence });
    return { kind: "sign", plan: { root, message, digest: bytesToHex(message) } };
  } catch {
    return refused("bad_entries");
  }
}

/** @throws {never} */
export function splitSignerKey(seed: string): SplitSignerKey | undefined {
  try {
    if (!/^[0-9a-f]{64}$/u.test(seed)) return undefined;
    const secret = hexToBytes(seed);
    const publicKey = ed25519.getPublicKey(secret);
    const signer = addressOf(publicKey);
    if (signer === undefined) return undefined;
    return {
      address: signer,
      attest: (message) => {
        try {
          const signature = ed25519.sign(message, secret);
          return signature.length === 64 && ed25519.verify(signature, message, publicKey, { zip215: false }) ? bytesToHex(signature) : undefined;
        } catch {
          return undefined;
        }
      },
    };
  } catch {
    return undefined;
  }
}

/** @throws {never} */
export function solanaAttestation(signature: string, root: Bytes32, signer: Address): string {
  return JSON.stringify({ signature, root, signer });
}
