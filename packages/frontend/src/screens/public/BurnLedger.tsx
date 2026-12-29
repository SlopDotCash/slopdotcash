// spec/fees/feeReport.md, "Story: Publish the burn ledger"; spec/fees/feeReport.md, "The ledger pages every finalized send and totals all finalized sends"; spec/frontend/recordPages.md, "A failed record read shows unavailable with retry and never empty receipts, and remount drops pending answers"
import { Alert, Button, ExternalLink, Metric, MetricGrid, Skeleton, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@repo/ui";
import { formatDateTime } from "../../app/format.ts";
import { retryOnce, useOnce } from "../../app/hooks.ts";
import type { PageRuntime } from "../../app/runtime.vibe";
import type { LedgerEntry, LedgerResult } from "../../kernels/burnLedger.ts";
import { loadBurnLedger } from "../../reads/buyback.vibe";

const steps: Readonly<Record<LedgerEntry["kind"], string>> = { bridge: "Sent to Robinhood Chain", buyback: "Bought SLOP", burn: "Burned" };

const short = (id: string) => (id.length > 20 ? `${id.slice(0, 10)}…${id.slice(-8)}` : id);

function resultText(result: LedgerResult): string {
  switch (result.kind) {
    case "Received":
      return result.amount;
    case "InTransit":
      return "In transit";
    case "Refunded":
      return "Refunded";
    case "None":
      return "";
    default: {
      const _exhaustive: never = result;
      return _exhaustive;
    }
  }
}

function Transaction({ entry }: { entry: LedgerEntry }) {
  if (entry.transaction === undefined) return null;
  const { id, url } = entry.transaction;
  return url === undefined ? (
    <span className="font-mono text-xs">{short(id)}</span>
  ) : (
    <ExternalLink href={url} className="font-mono text-xs whitespace-nowrap">
      {short(id)}
    </ExternalLink>
  );
}

export function BurnLedgerFailed({ cursor, onRetry }: { cursor: string | undefined; onRetry: () => void }) {
  return (
    <Alert
      variant="destructive"
      action={
        <span className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={onRetry}>Try again</Button>
          {cursor === undefined ? null : (
            <Button variant="outline" size="sm" asChild><a href="/buyback">Newest transactions</a></Button>
          )}
        </span>
      }
    >
      The burn ledger is not available right now.
    </Alert>
  );
}

export function BurnLedger({ runtime, cursor }: { runtime: PageRuntime; cursor: string | undefined }) {
  const key = `burn-ledger:${cursor ?? ""}`;
  const state = useOnce(runtime, key, () => loadBurnLedger(cursor));
  if (state.status === "running") return <Skeleton shape="table" label="Loading the burn ledger" />;
  if (state.status === "failed") return <BurnLedgerFailed cursor={cursor} onRetry={() => retryOnce(runtime, key)} />;
  const ledger = state.value;
  return (
    <section aria-label="Burn ledger" className="flex flex-col gap-4">
      <MetricGrid>
        <Metric label="SLOP bought" value={ledger.bought} />
        <Metric label="SLOP burned" value={ledger.burned} />
        <Metric
          label="SLOP in the fee wallet"
          value={ledger.balance?.amount ?? "Unavailable"}
          detail={ledger.balance === undefined ? undefined : `Finalized block ${ledger.balance.block} · ${formatDateTime(ledger.balance.time)}`}
        />
      </MetricGrid>
      {ledger.bridgeLegs.length === 0 ? null : (
        <ul aria-label="Bridge orders not yet arrived" className="flex flex-col gap-1 text-sm text-muted-foreground">
          {ledger.bridgeLegs.map((leg) => (
            <li key={leg.network}>
              From {leg.network}: {leg.unarrived}
            </li>
          ))}
        </ul>
      )}
      <p className="text-sm text-muted-foreground">
        SLOP burned counts the buyback&apos;s burns from the fee wallet. SLOP kept from submission and report deposits goes straight to the burn address and is not counted here.
      </p>
      {ledger.entries.length === 0 ? (
        <p className="text-sm text-muted-foreground">{cursor === undefined ? "Nothing has been bought or burned yet." : "No older transactions."}</p>
      ) : (
        <Table label="Orders, purchases and burns">
          <TableHeader>
            <TableRow>
              <TableHead className="whitespace-nowrap">Final</TableHead>
              <TableHead className="whitespace-nowrap">Step</TableHead>
              <TableHead className="text-right whitespace-nowrap">Amount</TableHead>
              <TableHead className="text-right whitespace-nowrap">Result</TableHead>
              <TableHead className="whitespace-nowrap">Transaction</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {ledger.entries.map((entry) => (
              <TableRow key={entry.id}>
                <TableCell className="whitespace-nowrap">{formatDateTime(entry.finalizedAt)}</TableCell>
                <TableCell className="whitespace-nowrap">
                  {steps[entry.kind]} · {entry.network}
                  {entry.order === undefined ? null : <span className="block font-mono text-xs text-muted-foreground">Order {short(entry.order)}</span>}
                </TableCell>
                <TableCell className="text-right font-mono text-xs whitespace-nowrap tabular-nums">{entry.amount}</TableCell>
                <TableCell className="text-right font-mono text-xs whitespace-nowrap tabular-nums">{resultText(entry.result)}</TableCell>
                <TableCell className="whitespace-nowrap"><Transaction entry={entry} /></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {cursor !== undefined || ledger.next !== null ? (
        <nav aria-label="Burn ledger pages" className="flex flex-wrap gap-3">
          {cursor === undefined ? null : (
            <Button variant="outline" size="sm" asChild><a href="/buyback">Newest transactions</a></Button>
          )}
          {ledger.next === null ? null : (
            <Button variant="outline" size="sm" asChild><a href={`/buyback?before=${encodeURIComponent(ledger.next)}`}>Older transactions</a></Button>
          )}
        </nav>
      ) : null}
    </section>
  );
}
