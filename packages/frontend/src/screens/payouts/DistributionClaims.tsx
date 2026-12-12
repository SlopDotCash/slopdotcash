// spec/settlement/slopDistribution.md, "A member's row says computed, claimable or claimed, and never claimable before live"; spec/ui/status.md, "Read states show loading, emptiness, staleness and failure differently"
import type { DistributionAccount } from "@repo/fees/client";
import { Address, Alert, Button, Skeleton } from "@repo/ui";
import { Coins } from "lucide-react";
import { retryOnce, usePrivateOnce } from "../../app/hooks.ts";
import type { PageRuntime } from "../../app/runtime.vibe";
import { loadDistribution } from "../../flows/account/distribution.vibe";
import { formatSlopAmount } from "../../kernels/standingDepositItem.ts";
import { PayoutRow } from "./PayoutRow.tsx";
import { formatCycleMonth, type Presentation } from "./status.ts";

const presentations: Readonly<Record<DistributionAccount["state"], Presentation>> = {
  not_filed: { tone: "Neutral", icon: "Dot", label: "Not filed" },
  computed: { tone: "Neutral", icon: "Clock", label: "Computed, not yet claimable" },
  claimable: { tone: "Positive", icon: "Wallet", label: "Claimable" },
  claimed: { tone: "Positive", icon: "Check", label: "Claimed" },
  unknown: { tone: "Caution", icon: "Alert", label: "Claim status unknown" },
};

const roles: Readonly<Record<DistributionAccount["rows"][number]["role"], string>> = { contributor: "Contributor", maintainer: "Maintainer" };

function Body({ data }: { data: DistributionAccount }) {
  if (data.months === 0) return <p className="text-sm text-muted-foreground">No month filed yet. December 2026 is the first month filed, once its allocations freeze.</p>;
  if (data.state === "not_filed") return <p className="text-sm text-muted-foreground">No SLOP was filed for your account.</p>;
  const status = presentations[data.state];
  const live = data.state === "claimable" || data.state === "claimed";
  return (
    <>
      <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
        <div>
          <dt className="text-xs text-muted-foreground">Filed</dt>
          <dd className="font-mono font-semibold text-foreground">{formatSlopAmount(data.filedBase, data.decimals)}</dd>
        </div>
        {live ? (
          <>
            <div>
              <dt className="text-xs text-muted-foreground">Claimable now</dt>
              <dd className="font-mono font-semibold text-foreground">{formatSlopAmount(data.claimableBase, data.decimals)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Already claimed</dt>
              <dd className="font-mono text-foreground">{formatSlopAmount(data.claimedBase, data.decimals)}</dd>
            </div>
          </>
        ) : null}
      </dl>
      <ul aria-labelledby="distribution-heading">
        {data.rows.map((row) => (
          <PayoutRow
            key={`${row.period}/${row.projectId}/${row.role}`}
            chain="robinhood"
            network="robinhood-mainnet"
            projectId={row.projectId}
            amount={{ amount: row.amountBase, decimals: data.decimals, symbol: "SLOP" }}
            note={`${formatCycleMonth(row.period)} · ${roles[row.role]}`}
            status={status}
          />
        ))}
      </ul>
      {data.wallet ? (
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span>Claim wallet on Robinhood Chain:</span>
          <Address value={data.wallet} label="Distribution claim wallet" />
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">
          Claims go to your Robinhood Chain payout wallet in <a href="/account#wallets" className="text-primary underline underline-offset-4">Settings</a>. The wallet used by the first live claim tree stays fixed for this program.
        </p>
      )}
    </>
  );
}

export function DistributionClaims({ runtime, githubId }: { runtime: PageRuntime; githubId: string }) {
  const key = `slop-distribution:${githubId}`;
  const loaded = usePrivateOnce(runtime, key, () => loadDistribution(githubId));
  return (
    <section aria-labelledby="distribution-heading" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="distribution-heading" className="flex items-center gap-2 text-lg font-semibold text-foreground">
          <Coins aria-hidden className="size-5 text-primary" /> SLOP distribution
        </h2>
        <a href="/buyback" className="text-sm text-primary underline underline-offset-4">
          Buyback terms
        </a>
      </div>
      {loaded.status === "running" ? <Skeleton shape="table" count={1} label="Checking your SLOP distribution" /> : null}
      {loaded.status === "failed" ? (
        <Alert variant="destructive" action={<Button variant="outline" size="sm" onClick={() => retryOnce(runtime, key)}>Retry</Button>}>
          <p>SLOP distribution unavailable</p>
        </Alert>
      ) : null}
      {loaded.status === "done" ? <Body data={loaded.value} /> : null}
    </section>
  );
}
