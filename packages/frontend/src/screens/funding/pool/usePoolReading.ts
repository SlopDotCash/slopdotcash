// spec/frontend/fundPool.md, "The page shows the first unfinished step"; spec/frontend/fundPool.md, "A balance known to be old asks for nothing"; spec/frontend/fundPool.md, "A deposit review opens only for the month and the balance the amount was made for"; spec/frontend/projections.md, "Pool funding is Funded, Withdrawn or points only"; spec/settlement/vaultSnapshots.md, "A failed refresh keeps the last totals marked stale"
import { toAmount } from "@repo/settlement/kernels/amounts";
import { Effect } from "effect";
import { useState } from "react";
import { awaitsCount, awaitsLive, observedAfter, type FundFacts, type NewVaults, readingUsable } from "../../../../gen/frontend__fundPool.ts";
import { MAINNETS } from "../../../kernels/assetText.ts";
import { networkPays } from "../../../kernels/payingNetworks.ts";
import type { FundingVault, PoolFunding } from "../../../kernels/poolFunding.ts";
import type { PoolFundingIndex } from "../../../reads/funding.vibe";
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

export type Reading = "Read" | "Reading" | "ReadingAgain" | "ReadingNewVault" | "Unread";

export interface PoolReading {
  readonly nowMs: number;
  readonly reading: Reading;
  readonly facts: FundFacts | undefined;
  readonly funding: PoolFunding;
  readonly row: FundingVault | undefined;
  readonly newVaults: NewVaults;
  readonly settledHere: boolean;
  readonly reload: () => void;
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
  const usable = readingUsable({
    current: settled,
    totalsStale: snapshot?.stale === true,
    totalsDiffer: typeof snapshot?.freeBalance === "string" && snapshot.freeBalance !== free,
    depositJustFinal: settledHere,
  });
  const behind = settled && deployment !== undefined && (row === undefined || !usable);
  useSettled(totals, behind ? `pool-behind:${deployment.vault}:${seen.reads}` : "pool-behind:no", () => (behind ? Effect.sync(() => read.onRetry?.()) : Effect.void));
  const funding = projectFunding({ project: shown, read: { status, vaults }, networkPays, nowMs });
  const facts = behind ? undefined : fundFacts({ project, row, funding, walletConfirmed, nowMs });
  const network = shown.rewardAsset?.network;
  const locksThere = network === "solana" && [...(read.value?.values() ?? [])].flat().some((vault) => vault.network === MAINNETS.solana && (vault.openPledgedGross ?? undefined) !== undefined);
  const reading = facts !== undefined ? "Read" : status === "Loading" ? "Reading" : settled ? (row === undefined ? "ReadingNewVault" : "ReadingAgain") : "Unread";
  return {
    nowMs,
    reading,
    facts,
    funding,
    row,
    newVaults: locksThere ? "NewVaultsHaveLocks" : "NewVaultsUnknown",
    settledHere,
    reload: () => {
      read.onRetry?.();
      reloadTotalsOf(totals, project.id);
    },
  };
}
