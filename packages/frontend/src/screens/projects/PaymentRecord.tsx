// spec/frontend/projections.md, "Ordinary public payment rows require finalized evidence and a public account"; spec/frontend/presentation.md, "Amounts display exactly in their asset's decimals with grouped whole digits and no trailing fraction zeros"
import type { PublicVaultPayment } from "@repo/settlement/client";
import { isNetworkKey, NETWORKS } from "@repo/settlement/kernels/networks";
import { Button, cn, ExternalLink, NetworkMark, Skeleton, Status, StatusIcon, target } from "@repo/ui";
import { ExternalLink as ExternalLinkIcon } from "lucide-react";
import { type ReactNode, useState } from "react";
import type { ReadStatus } from "../../../gen/frontend__requests.ts";
import { CHAIN_NAMES, type NamedRewardAsset, paymentAssetSymbol } from "../../kernels/assetText.ts";
import { transactionUrl } from "../../kernels/explorers.ts";
import type { Shown } from "../home/listing.ts";
import { PayoutAmount } from "../payouts/PayoutAmount.tsx";
import { formatMonth } from "./summary.ts";

export type PaymentRecordProps = {
  name: ReactNode;
  detail: ReactNode;
  amount: ReactNode;
  action?: ReactNode;
};

export function PaymentRecord({ name, detail, amount, action }: PaymentRecordProps) {
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_minmax(8rem,auto)_auto] items-center gap-x-6 gap-y-3 border-b border-border py-4 last:border-b-0 max-md:grid-cols-1">
      <div className="grid min-w-0 gap-1">
        <strong className="font-bold text-foreground">{name}</strong>
        <small className="mt-1.25 text-ui leading-page text-muted-foreground">{detail}</small>
      </div>
      <div className="grid min-w-0 justify-items-end gap-1 max-md:justify-items-start">{amount}</div>
      {action ? <div className="min-w-0">{action}</div> : null}
    </li>
  );
}

export type VaultPaymentRecordProps = {
  payment: PublicVaultPayment;
  projectName?: string;
  asset?: NamedRewardAsset;
};

/** @throws {never} */
function testnet(network: string): boolean {
  return isNetworkKey(network) && NETWORKS[network].testnet;
}

function Chip({ label }: { label: string }) {
  return <Status badge presentation={{ tone: "Neutral", icon: "Dot", label }} />;
}

export function VaultPaymentRecord({ payment, projectName, asset }: VaultPaymentRecordProps) {
  const href = transactionUrl(payment.network, payment.transactionId);
  return (
    <PaymentRecord
      name={projectName ?? payment.projectId}
      detail={
        <span className="inline-flex flex-wrap items-center gap-1">
          <Chip label="Vault" /> <NetworkMark network={CHAIN_NAMES[payment.chain]} showName={false} size="sm" className="[&>svg]:size-4.5" /> {payment.contributionMonth ? formatMonth(payment.contributionMonth) : "—"}
          {testnet(payment.network) ? (
            <>
              {" "}
              <Chip label="Testnet" />
            </>
          ) : null}
        </span>
      }
      amount={
        <>
          <small className="mt-1.25 text-ui leading-page text-muted-foreground">Net</small>
          <PayoutAmount amount={payment.netBase} decimals={payment.assetDecimals} symbol={paymentAssetSymbol(payment, asset)} token={payment.assetAddress} />
        </>
      }
      action={
        href ? (
          <ExternalLink href={href} label="View transaction" title="View transaction" className={cn(target, "inline-grid size-8 place-items-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground motion-safe:transition-colors motion-safe:duration-fast motion-safe:ease-standard")}>
            <ExternalLinkIcon aria-hidden className="size-4" />
          </ExternalLink>
        ) : (
          <StatusIcon icon="Slash" role="img" aria-label="Transaction unavailable" />
        )
      }
    />
  );
}

export type VaultPaymentHistoryProps = {
  payments: Shown<ReadonlyArray<PublicVaultPayment>>;
  nameOf: (projectId: string) => string | undefined;
  assetOf?: (projectId: string) => NamedRewardAsset | undefined;
  className?: string;
};

const recentPayments = 5;

const pending: ReadonlySet<ReadStatus> = new Set(["Idle", "Loading"]);

const settled: ReadonlySet<ReadStatus> = new Set(["Current", "Empty", "Stale"]);

export function VaultPaymentHistory({ payments, nameOf, assetOf, className }: VaultPaymentHistoryProps) {
  const [showAll, setShowAll] = useState(false);
  const rows = payments.value ?? [];
  return (
    <section aria-label="Finalized project payments" className={cn("flex flex-col items-start", className)}>
      <h2 className="mb-4 text-name leading-page font-extrabold tracking-tight text-foreground uppercase">Payments</h2>
      {pending.has(payments.status) ? (
        <Skeleton shape="list" label="Loading project payments" className="w-full" />
      ) : !settled.has(payments.status) ? (
        <p role="status" className="text-muted-foreground">
          Payments unavailable ·{" "}
          <Button variant="link" aria-label="Retry project payments" onClick={payments.onRetry}>
            Retry
          </Button>
        </p>
      ) : rows.length === 0 ? (
        <p className="text-muted-foreground">No payments yet</p>
      ) : (
        <>
          <ul className="flex w-full flex-col">
            {(showAll ? rows : rows.slice(0, recentPayments)).map((payment) => (
              <VaultPaymentRecord key={payment.id} payment={payment} projectName={nameOf(payment.projectId)} asset={assetOf?.(payment.projectId)} />
            ))}
          </ul>
          {rows.length > recentPayments ? (
            <Button variant="outline" size="sm" aria-expanded={showAll} onClick={() => setShowAll(!showAll)}>
              {showAll ? "Show less" : `All ${rows.length}`}
            </Button>
          ) : null}
        </>
      )}
    </section>
  );
}
