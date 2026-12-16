// spec/frontend/projections.md, "Story: Let anyone fund a project from its public page and see who funded"; spec/settlement/vaultDeposits.md, "The funders read lists the newest 50 deposits with the full count and names a depositor only by one public, open, wallet-signed registration"; spec/settlement/usdInvoices.md, "Public attribution lists only VaultFunded invoices and omits all secret payment references"
import { formatBaseUnits } from "@repo/settlement/kernels/amounts";
import { Button, DataState, ExternalLink, ListItem, NetworkMark, Skeleton, TokenAmount } from "@repo/ui";
import { ExternalLink as LinkOut } from "lucide-react";
import { useState } from "react";
import { type FundersView, noFundersText } from "../../../../gen/frontend__projections.ts";
import { CHAIN_NAMES, type NamedRewardAsset, paymentAssetSymbol } from "../../../kernels/assetText.ts";
import { transactionUrl } from "../../../kernels/explorers.ts";
import { formatDate } from "../../projects/summary.ts";
import type { ProjectDeposits } from "./funding.vibe";

export type VaultFundersProps = {
  view: FundersView;
  funders?: ProjectDeposits;
  asset?: NamedRewardAsset;
  onRetry: () => void;
};

type Deposit = ProjectDeposits["deposits"][number];

const shownRows = 5;
const linkClass = "font-bold text-foreground underline-offset-4 hover:underline";

export function shortAddress(address: string): string {
  const head = address.startsWith("0x") || address.startsWith("0X") ? 6 : 4;
  return address.length <= head + 5 ? address : `${address.slice(0, head)}…${address.slice(-4)}`;
}

function Depositor({ address }: { address: string }) {
  return (
    <code title={address} className="font-mono text-xs">
      {shortAddress(address)}
    </code>
  );
}

function safeHttpsHref(raw: string | null | undefined): string | undefined {
  if (!raw || !raw.startsWith("https://")) return undefined;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "https:" && parsed.username === "" && parsed.password === "" && parsed.hostname.length > 0 ? raw : undefined;
  } catch {
    return undefined;
  }
}

function FunderRow({ deposit, asset }: { deposit: Deposit; asset?: NamedRewardAsset }) {
  const href = transactionUrl(deposit.network, deposit.transactionId);
  const attribution = deposit.invoiceAttribution;
  const funderHref = safeHttpsHref(attribution?.funderUrl);
  return (
    <ListItem
      title={
        attribution ? (
          funderHref ? (
            <ExternalLink href={funderHref} className={linkClass}>
              {attribution.funderName}
            </ExternalLink>
          ) : (
            <span className="font-bold text-foreground">{attribution.funderName}</span>
          )
        ) : deposit.githubLogin ? (
          <a href={`/contributors/${encodeURIComponent(deposit.githubLogin)}`} className={linkClass}>
            {deposit.githubLogin}
          </a>
        ) : (
          <Depositor address={deposit.depositor} />
        )
      }
      detail={
        <span className="flex flex-wrap items-center gap-1">
          <NetworkMark network={CHAIN_NAMES[deposit.chain]} showName={false} size="sm" />
          {formatDate(deposit.depositedAt)}
          {attribution ? (
            <>
              {" · "}
              <span>USD invoice {attribution.invoiceNumber}</span>
              {" · "}
              <Depositor address={deposit.depositor} />
            </>
          ) : deposit.githubLogin ? (
            <>
              {" · "}
              <Depositor address={deposit.depositor} />
            </>
          ) : null}
        </span>
      }
      trailing={
        <TokenAmount
          value={formatBaseUnits({ value: BigInt(deposit.amountBase), decimals: deposit.assetDecimals })}
          symbol={paymentAssetSymbol({ network: deposit.network, assetAddress: deposit.assetAddress, assetDecimals: deposit.assetDecimals }, asset)}
          token={deposit.assetAddress}
        />
      }
      actions={
        href ? (
          <ExternalLink href={href} label="View deposit transaction" title="View deposit transaction">
            <LinkOut aria-hidden="true" className="size-4" />
          </ExternalLink>
        ) : null
      }
    />
  );
}

export function VaultFunders({ view, funders, asset, onRetry }: VaultFundersProps) {
  const [showAll, setShowAll] = useState(false);
  if (view === "FundersHidden") return null;
  const deposits = funders?.deposits ?? [];
  const list = funders === undefined ? null : (
    <>
      <ul className="flex flex-col">
        {(showAll ? deposits : deposits.slice(0, shownRows)).map((deposit) => (
          <FunderRow key={deposit.id} deposit={deposit} asset={asset} />
        ))}
      </ul>
      {deposits.length > shownRows ? (
        <Button variant="secondary" size="sm" className="self-start" aria-expanded={showAll} onClick={() => setShowAll(!showAll)}>
          {showAll ? "Show less" : `Newest ${deposits.length}`}
        </Button>
      ) : null}
      {funders.total > deposits.length ? (
        <p className="text-sm text-muted-foreground">
          {funders.total} deposits recorded. The newest {deposits.length} are listed.
        </p>
      ) : null}
    </>
  );
  return (
    <section aria-label="Funded by" className="flex flex-col gap-3">
      <h3 className="text-lg font-bold text-foreground">Funded by</h3>
      {view === "FundersError" ? (
        <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
          Funders unavailable ·
          <Button variant="link" size="sm" aria-label="Retry funders" onClick={onRetry}>
            Retry
          </Button>
        </p>
      ) : view === "NoFunders" ? (
        <p className="text-sm text-muted-foreground">{noFundersText}</p>
      ) : view === "FundersLoading" || list === null ? (
        <Skeleton shape="list" label="Loading funders" />
      ) : view === "FundersStale" ? (
        <DataState status="Stale" onRetry={onRetry} retryLabel="Retry funders">
          {list}
        </DataState>
      ) : (
        list
      )}
    </section>
  );
}
