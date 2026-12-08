// spec/settlement/prizePots.md, "A pot is funded when it holds its stated amount"; spec/contracts/evmPrize.md, "The sponsor withdraws nothing while the pot is locked"; spec/contracts/evmPrize.md, "The sponsor objects to one split proposal per vault, during its 72-hour review, and an objection never releases the pot early"
import type { PrizePot } from "@repo/settlement/client";
import { formatAssetAmount, networkLabel } from "../../kernels/assetText.ts";
import { formatDate } from "../projects/summary.ts";

export const prizeDecimals = 6;
const backstopSeconds = 90 * 86_400;

export const prizeText = {
  empty: "No prize pots are open yet.",
  missing: "This prize pot does not exist.",
  depositNote: "Deposits are not refunded. Unused money goes back to the sponsor after the payout deadline, less 2%.",
  standings: "Standings will show here once scoring for prize windows is live.",
  waitingVault: "Waiting for the network to finalize the vault.",
  waitingSignature: "Waiting for Slop's signature.",
  closed: "Prize pots are not open yet. Write to hello@slop.cash to be one of the first sponsors.",
  notOpenHere: "Prize pots are not open on this network yet.",
  refused: "Slop refused these picks. Check them and submit again.",
} as const;

export const dateOf = (seconds: number) => formatDate(new Date(seconds * 1000).toISOString());

export const amountOf = (pot: PrizePot, minor: string | bigint) => formatAssetAmount(BigInt(minor), { network: pot.network, assetAddress: pot.token, assetDecimals: prizeDecimals });

export const ruleText = (pot: PrizePot) => (pot.rule === "split" ? "Split by merged work" : "Sponsor picks winners");

export const windowText = (pot: PrizePot, now: number) => (now < pot.windowEnd ? `Open until ${dateOf(pot.windowEnd)}` : "Window closed");

export const lockText = (pot: PrizePot) => `Locked until ${dateOf(pot.payoutDeadline)}: nobody, Slop included, can take this money out before then except as awards.`;

export const stakeText = (pot: PrizePot) => `${amountOf(pot, pot.statedAmount)} on ${networkLabel(pot.network)}`;

export function fundingText(pot: PrizePot): string | undefined {
  if (pot.chain?.funded === true) return undefined;
  return `Not funded yet: ${amountOf(pot, pot.chain?.totalDeposited ?? "0")} of ${amountOf(pot, pot.statedAmount)}`;
}

export const splitCommitted = (pot: PrizePot) => pot.chain?.split !== undefined && pot.chain.split.chunks > 0 && pot.chain.split.committedChunks === pot.chain.split.chunks;

export function splitText(pot: PrizePot): string | undefined {
  const split = pot.chain?.split;
  if (split === undefined || split.voided) return undefined;
  if (splitCommitted(pot)) return "Committed";
  if (split.objected) return "Sponsor objected";
  return `Split proposed, review ends ${dateOf(split.reviewEndsAt)}`;
}

export const inReview = (pot: PrizePot, now: number) => {
  const split = pot.chain?.split;
  return split !== undefined && !split.voided && !split.objected && split.committedChunks === 0 && now < split.reviewEndsAt;
};

export const withdrawable = (pot: PrizePot, now: number) =>
  pot.chain !== undefined && BigInt(pot.chain.freeBalance) > 0n
  && (now >= pot.windowEnd + backstopSeconds || (now >= pot.payoutDeadline && (pot.rule === "picks" || splitCommitted(pot))));
