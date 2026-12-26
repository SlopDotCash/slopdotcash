// spec/frontend/fundPool.md, "The page shows the first unfinished step"; spec/frontend/fundPool.md, "A balance known to be old asks for nothing"; spec/frontend/fundPool.md, "A deposit review opens only for the month and the balance the amount was made for"; spec/frontend/projections.md, "Pool funding is Funded, Withdrawn or points only"; spec/settlement/vaultSnapshots.md, "A failed refresh keeps the last totals marked stale"; spec/settlement/vaultSnapshots.md, "A page that asks for money can read a vault's latest totals, which are never stored or shown as funds"
import { fromAmount, toAmount } from "@repo/settlement/kernels/amounts";
import { Effect } from "effect";
import { useState } from "react";
import { arriving, depositArrived as hasArrived, type SeenFunds } from "../../../../gen/frontend__ownerVault.ts";
import { awaitsCount, awaitsLive, observedAfter, type FundFacts, type NewVaults, readingUsable } from "../../../../gen/frontend__fundPool.ts";
import { MAINNETS } from "../../../kernels/assetText.ts";
import { networkPays } from "../../../kernels/payingNetworks.ts";
import type { FundingVault, PoolFunding } from "../../../kernels/poolFunding.ts";
import type { PoolFundingIndex } from "../../../reads/funding.vibe";
import { type LatestVault, loadVaultLatest, type ReadFunds } from "../../../reads/payments.vibe";
import { depositArrived } from "../../../wallets/owner/sendGuard.ts";
import { useShownRead } from "../../projects/hooks.ts";
import type { ShownProject } from "../../projects/project.schema.ts";
import type { ShownRead } from "../../projects/reads.vibe";
import { projectFunding } from "../../projects/summary.ts";
import { vaultEdgeSeconds } from "@repo/settlement/client";
import { totalsRuntime } from "../vault/funding.vibe";
import { reloadTotalsOf, useSettled, useTotals } from "../vault/hooks.ts";
import { type FundingDeployment, type FundingProject, sameVault } from "../vault/project.schema.ts";
import { readClock, usePageClock } from "./clock.ts";
import { fundFacts } from "./facts.ts";
import { depositCounted, finalDepositOf } from "./settledDeposit.ts";

export type Reading = "Read" | "Reading" | "ReadingAgain" | "ReadingNewVault" | "DepositArriving" | "Unread";

export interface PoolReading {
  readonly nowMs: number;
  readonly reading: Reading;
  readonly facts: FundFacts | undefined;
  readonly funding: PoolFunding;
  readonly row: FundingVault | undefined;
  readonly newVaults: NewVaults;
  readonly settledHere: boolean;
  readonly arrived: string | undefined;
  readonly reload: () => void;
}

const noLatest: ReadonlyArray<LatestVault> = [];
let asks = 0;

/** @throws {RangeError} */
function amounts({ deposited, free }: ReadFunds): SeenFunds {
  return { deposited: toAmount(deposited), free: toAmount(free) };
}

/** @throws {never} */
function nextAsk(): number {
  asks += 1;
  return asks;
}

export function usePoolReading({ pool, project, shown, deployment, walletConfirmed }: {
  readonly pool: ShownRead<PoolFundingIndex>;
  readonly project: FundingProject;
  readonly shown: ShownProject;
  readonly deployment: FundingDeployment | undefined;
  readonly walletConfirmed: boolean;
}): PoolReading {
  const nowMs = usePageClock();
  const read = useShownRead(pool, "all");
  const totals = totalsRuntime(project.id);
  const observed = useTotals(totals, project.id);
  const [seen, setSeen] = useState({ observed, reads: 0 });
  if (seen.observed !== observed) setSeen({ observed, reads: seen.reads + 1 });
  const [indexed, setIndexed] = useState({ value: read.value, reads: 0 });
  if (indexed.value !== read.value) setIndexed({ value: read.value, reads: indexed.reads + 1 });
  useSettled(totals, `pool-clock:${seen.reads}:${indexed.reads}`, () => Effect.sync(readClock));
  const status = read.status === "Loading" && read.value !== undefined ? "Current" : read.status;
  const vaults = read.value?.get(project.id);
  const same = (vault: { readonly network: string; readonly vault: string }) => deployment !== undefined && vault.network === deployment.network && sameVault(deployment.network, vault.vault, deployment.vault);
  const row = vaults?.find(same);
  const snapshot = observed?.snapshots.find(same);
  const settled = status === "Current" || status === "Empty";
  const free = row?.freeBalance?.toString();
  const final = deployment === undefined ? undefined : finalDepositOf(deployment);
  const rowFree = row?.freeBalance ?? undefined;
  const totalsAgree = snapshot !== undefined && !snapshot.stale && snapshot.freeBalance === free;
  const readSince = final !== undefined && observed !== undefined && totalsAgree && observedAfter(observed.startedAtMs, Math.max(0, Date.parse(observed.servedAt) - Date.parse(snapshot.observedAt)), vaultEdgeSeconds * 1000, final.atMs);
  const settledHere =
    final !== undefined &&
    rowFree !== undefined &&
    (final.liveFree === undefined ? awaitsCount(true, toAmount(final.sentFree ?? rowFree), toAmount(rowFree), readSince) : awaitsLive(toAmount(final.liveFree), toAmount(rowFree), readSince));
  const readBefore = settledHere && observed !== undefined && observed.startedAtMs < final.atMs;
  useSettled(totals, readBefore ? `pool-totals-again:${final.atMs}:${seen.reads}` : "pool-totals-again:no", () => Effect.sync(() => (readBefore ? reloadTotalsOf(totals, project.id) : undefined)));
  const caughtUp = final !== undefined && rowFree !== undefined && !settledHere;
  useSettled(totals, caughtUp ? `pool-caught-up:${deployment?.vault}:${final.atMs}` : "pool-caught-up:no", () => Effect.sync(() => (caughtUp && deployment !== undefined ? depositCounted(deployment) : undefined)));
  const [ask, setAsk] = useState(nextAsk);
  const asksLatest = settled && deployment !== undefined;
  const latest = useSettled(totals, asksLatest ? `pool-latest:${deployment.vault}:${ask}:${seen.reads}:${indexed.reads}` : "pool-latest:no", () => (asksLatest ? loadVaultLatest(project.id) : Effect.succeed(noLatest)));
  const [known, setKnown] = useState<ReadonlyArray<LatestVault>>();
  const answered = !asksLatest || latest.status === "running" ? undefined : latest.status === "done" ? latest.value : noLatest;
  if (answered !== undefined && answered !== known) setKnown(answered);
  const newest = known?.find(same);
  const funds = newest === undefined || settledHere ? undefined : { final: amounts(newest.finalFunds), latest: amounts(newest.latestFunds) };
  const onItsWay = funds !== undefined && hasArrived(funds.final, funds.latest);
  const latestUnasked = asksLatest && known === undefined;
  const usable = readingUsable({
    current: settled,
    totalsStale: snapshot?.stale === true,
    totalsDiffer: typeof snapshot?.freeBalance === "string" && snapshot.freeBalance !== free || (newest !== undefined && rowFree !== undefined && newest.finalFunds.free > rowFree),
    depositJustFinal: settledHere,
    depositArriving: onItsWay,
  });
  const behind = settled && deployment !== undefined && (row === undefined || !usable);
  useSettled(totals, behind ? `pool-behind:${deployment.vault}:${seen.reads}` : "pool-behind:no", () => (behind ? Effect.sync(() => read.onRetry?.()) : Effect.void));
  const funding = projectFunding({ project: shown, read: { status, vaults }, networkPays, nowMs });
  const network = shown.rewardAsset?.network;
  const facts = behind || latestUnasked ? undefined : fundFacts({ project, network, row, funding, walletConfirmed, nowMs });
  const locksThere = network === "solana" && [...(read.value?.values() ?? [])].flat().some((vault) => vault.network === MAINNETS.solana && (vault.openPledgedGross ?? undefined) !== undefined);
  const reading = facts !== undefined ? "Read" : status === "Loading" || latestUnasked ? "Reading" : onItsWay ? "DepositArriving" : settled ? (row === undefined ? "ReadingNewVault" : "ReadingAgain") : "Unread";
  return {
    nowMs,
    reading,
    facts,
    funding,
    row,
    newVaults: locksThere ? "NewVaultsHaveLocks" : "NewVaultsUnknown",
    settledHere,
    arrived: deployment === undefined || funds === undefined || !onItsWay ? undefined : depositArrived(fromAmount(arriving(funds.final, funds.latest)), deployment, shown.rewardAsset?.decimals ?? 6),
    reload: () => {
      setAsk(nextAsk);
      read.onRetry?.();
      reloadTotalsOf(totals, project.id);
    },
  };
}
