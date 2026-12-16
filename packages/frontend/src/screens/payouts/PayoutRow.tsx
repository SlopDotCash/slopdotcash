// spec/frontend/projections.md, "Award, funding and settlement status are independent facts"; spec/frontend/projections.md, "Payment states keep award, funding and settlement apart"
import { type Chain, isNetworkKey, NETWORKS } from "@repo/settlement/kernels/networks";
import { cn, focusRing, ListItem, NetworkMark, Status, target, TransactionStatus } from "@repo/ui";
import type { ReactNode } from "react";
import { CHAIN_NAMES, networkLabel } from "../../kernels/assetText.ts";
import { PayoutAmount, type PayoutAmountProps } from "./PayoutAmount.tsx";
import type { Presentation } from "./status.ts";

export type PayoutRowProps = {
  chain: Chain;
  network: string;
  projectId?: string;
  amount: PayoutAmountProps;
  note?: string;
  status: Presentation;
  statusTitle?: string;
  statusHref?: string;
  explorerUrl?: string;
  explorerLabel?: string;
  children?: ReactNode;
};

const linkClass = "text-primary underline underline-offset-4 hover:decoration-2";

/** @throws {never} */
export function testNetwork(network: string): boolean {
  return isNetworkKey(network) && NETWORKS[network].testnet;
}

export function PayoutRow({ chain, network, projectId, amount, note, status, statusTitle, statusHref, explorerUrl, explorerLabel = "View transaction", children }: PayoutRowProps) {
  const name = networkLabel(network);
  const context = [testNetwork(network) ? name : undefined, note].filter((part): part is string => part !== undefined);
  const shown = <Status presentation={status} title={statusTitle} />;
  const statusLabel = statusTitle === undefined ? undefined : statusTitle.toLowerCase().includes(status.label.toLowerCase()) ? statusTitle : `${status.label} — ${statusTitle}`;
  return (
    <ListItem
      className="flex-wrap"
      leading={<NetworkMark network={CHAIN_NAMES[chain]} showName={false} role="img" aria-label={name} title={name} />}
      title={
        <span className="text-sm text-muted-foreground">
          {projectId !== undefined ? (
            <a href={`/projects/${encodeURIComponent(projectId)}`} className={linkClass}>
              {projectId}
            </a>
          ) : null}
          {context.length > 0 ? `${projectId !== undefined ? " · " : ""}${context.join(" · ")}` : null}
        </span>
      }
      trailing={<PayoutAmount {...amount} />}
      actions={
        <>
          {statusHref !== undefined ? (
            <a href={statusHref} aria-label={statusLabel} className={cn(focusRing, target, "rounded-sm hover:underline")}>
              {shown}
            </a>
          ) : explorerUrl !== undefined ? (
            <TransactionStatus presentation={status} explorerUrl={explorerUrl} explorerLabel={explorerLabel} title={statusTitle} />
          ) : (
            shown
          )}
          {children}
        </>
      }
    />
  );
}
