// spec/settlement/prizePots.md, "A pot is funded when it holds its stated amount"; spec/settlement/prizePots.md, "Slop prepares one unsigned step and the page signs it only when its own rebuild is identical"; spec/settlement/prizePots.md, "Standings are labelled not final, and a written list is shown as it is"; spec/contracts/evmPrize.md, "The sponsor withdraws nothing while the pot is locked"; spec/contracts/evmPrize.md, "The sponsor objects to one split proposal per vault, during its 72-hour review, and an objection never releases the pot early"
import type { PrizePot } from "@repo/settlement/client";
import { formatBaseUnits } from "@repo/settlement/kernels/amounts";
import { prizeTokenOf } from "@repo/settlement/kernels/prizeTokens";
import { formatAssetAmount, networkLabel } from "../../kernels/assetText.ts";
import { evmExplorerOrigin } from "../../kernels/explorers.ts";
import { formatDate } from "../projects/summary.ts";

export const decimalsOf = (pot: Pick<PrizePot, "network" | "token">) => prizeTokenOf(pot.network, pot.token)?.decimals ?? 6;
export const symbolOf = (pot: Pick<PrizePot, "network" | "token">) => prizeTokenOf(pot.network, pot.token)?.symbol ?? "tokens";
const backstopSeconds = 90 * 86_400;

export const prizeText = {
  empty: "No prizes are open yet.",
  missing: "This prize does not exist.",
  depositNote: "Deposits are not refunded. Unused money goes back to the sponsor, less 2%, after the payout deadline, or 90 days after the window ends for a split prize whose split has not been committed.",
  standings: "No merged work in this window yet.",
  standingsLive: "Live standings, not final. Amounts are set when the window closes and the data for it is complete.",
  standingsWaiting: "Standings update after the next data refresh.",
  standingsPending: "The split is written once the data for the window is complete.",
  standingsFailed: "Standings could not load.",
  waitingVault: "Waiting for the network to finalize the vault.",
  waitingSignature: "Waiting for Slop's signature.",
  pool: "Paid by Slop from its own vault and split by merged work during the event. It is apart from the outside prize.",
  poolFailed: "The contributor pool could not load.",
  closed: "Prizes are not open yet. Write to hello@slop.cash to be one of the first sponsors.",
  notOpenHere: "Prizes are not open on this network yet.",
  endedDraft: "This window has ended; start a new prize",
} as const;

const refusals: Readonly<Record<string, string>> = {
  over_balance: "they add up to more than the prize's free balance",
  excluded_actor: "a pick names an account that cannot receive an award",
  source_used: "a pick was already awarded",
  reason_missing: "a pick needs a reason of 20 to 500 characters",
  too_many: "a batch holds at most 50 picks",
  past_deadline: "the payout deadline has passed",
  wrong_batch: "this batch is already committed",
  bad_entries: "the picks could not be read",
};

export const refusedText = (refusal: string) => `Slop refused these picks: ${(Object.hasOwn(refusals, refusal) ? refusals[refusal] : undefined) ?? refusal.replaceAll("_", " ")}. Check them and submit again.`;

export const dateOf = (seconds: number) => formatDate(new Date(seconds * 1000).toISOString());

export const amountOf = (pot: PrizePot, minor: string | bigint) => {
  const token = prizeTokenOf(pot.network, pot.token);
  return token === undefined || token.stablecoin ? formatAssetAmount(BigInt(minor), { network: pot.network, assetAddress: pot.token, assetDecimals: decimalsOf(pot) }) : `${formatBaseUnits({ value: BigInt(minor), decimals: token.decimals })} ${token.symbol}`;
};

export const ruleText = (pot: PrizePot) => (pot.rule === "split" ? "Split by merged work" : "Sponsor picks winners");

export const windowText = (pot: PrizePot, now: number) => (now < pot.windowEnd ? `Open until ${dateOf(pot.windowEnd)}` : "Window closed");

export const lockText = (pot: PrizePot) => `Locked until ${dateOf(pot.payoutDeadline)}: nobody, Slop included, can take this money out before then except as awards.`;

export const stakeText = (pot: PrizePot) => `${amountOf(pot, pot.statedAmount)} on ${networkLabel(pot.network)}`;

export function fundingText(pot: PrizePot): string | undefined {
  if (pot.status !== "registered" || pot.chain?.funded === true) return undefined;
  if (pot.chain === undefined) return "Not funded yet";
  return `Not funded yet: ${amountOf(pot, pot.chain.totalDeposited)} of ${amountOf(pot, pot.statedAmount)}`;
}

export const splitCommitted = (pot: PrizePot) => pot.chain?.split !== undefined && pot.chain.split.chunks > 0 && pot.chain.split.committedChunks === 2 ** pot.chain.split.chunks - 1;

export function splitText(pot: PrizePot): string | undefined {
  const split = pot.chain?.split;
  if (split === undefined || split.voided) return undefined;
  if (splitCommitted(pot)) return "Committed";
  if (split.objected) return "Sponsor objected";
  return `Split proposed, review ends ${dateOf(split.reviewEndsAt)}`;
}

export const inReview = (pot: PrizePot, now: number) => {
  const split = pot.chain?.split;
  return split !== undefined && pot.chain?.objectionUsed !== true && !split.voided && !split.objected && split.committedChunks === 0 && now < split.reviewEndsAt;
};

export const withdrawable = (pot: PrizePot, now: number) =>
  pot.chain !== undefined && BigInt(pot.chain.freeBalance) > 0n
  && (now >= pot.windowEnd + backstopSeconds || (now >= pot.payoutDeadline && (pot.rule === "picks" || splitCommitted(pot))));

export const missedText = (backstopAt: number) => `No split was proposed in time. The money stays locked until ${dateOf(backstopAt)}, then returns to the sponsor less 2%.`;

export const cutText = (cut: number) => `${cut} more ${cut === 1 ? "account" : "accounts"} with merged work fell outside the 500 paid.`;

export function prizeExplorer(network: string, vault: string): string {
  if (network === "solana-mainnet") return `https://explorer.solana.com/address/${encodeURIComponent(vault)}`;
  return `${evmExplorerOrigin(network === "base-mainnet" ? "base" : "robinhood")}/address/${vault}`;
}

export interface PotDraft<T> {
  readonly potId: string;
  readonly value: T;
}

/** @throws {never} */
export function draftForPot<T>(potId: string, draft: PotDraft<T> | undefined): T | undefined {
  return draft !== undefined && draft.potId === potId ? draft.value : undefined;
}
