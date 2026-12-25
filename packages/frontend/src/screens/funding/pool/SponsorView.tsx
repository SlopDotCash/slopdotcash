// spec/frontend/fundPool.md, "A sponsor's link carries a number of months, and the page works the amount out"; spec/frontend/fundPool.md, "The owner sees every step, a sponsor only a deposit into an active project's vault"
import { Address, Button, StatusIcon } from "@repo/ui";
import type { ReactNode } from "react";
import { FundPoolFrame, Panel } from "./FundPoolView.tsx";
import type { SponsorTold } from "./sponsorTold.ts";

export const closedText = "This project is not open for funding yet.";
const lockText = "The owner still has to lock the month before it counts.";

export type SponsorViewProps = {
  name: string;
  projectHref: string;
  owner: string;
  told?: SponsorTold;
  awaitsLock?: boolean;
  thanks?: boolean;
  reading?: ReactNode;
  notice?: ReactNode;
  deposit?: ReactNode;
  onAgain?: () => void;
};

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5 border-b border-border px-4 py-3 last:border-0 sm:flex-row sm:items-center sm:gap-4">
      <dt className="text-sm text-muted-foreground sm:w-32 sm:shrink-0">{label}</dt>
      <dd className="min-w-0 text-sm text-foreground wrap-anywhere">{children}</dd>
    </div>
  );
}

function Thanks({ awaitsLock, projectHref, onAgain }: { awaitsLock: boolean; projectHref: string; onAgain?: () => void }) {
  return (
    <section role="status" aria-label="Your deposit" className="flex flex-col gap-4">
      <h2 className="flex items-center gap-2 text-lg font-semibold text-foreground">
        <StatusIcon icon="Check" aria-hidden className="size-5 shrink-0 text-ok" />
        Thank you. The pool now holds your deposit.
      </h2>
      {awaitsLock ? <p className="text-foreground">{lockText}</p> : null}
      <div className="flex flex-wrap gap-3">
        <Button asChild variant="secondary">
          <a href={projectHref}>See the project page</a>
        </Button>
        {onAgain ? (
          <Button variant="outline" onClick={onAgain}>
            Make another deposit
          </Button>
        ) : null}
      </div>
    </section>
  );
}

export function SponsorView({ name, projectHref, owner, told, awaitsLock = false, thanks = false, reading, notice, deposit, onAgain }: SponsorViewProps) {
  const closed = told?.ask === "SponsorNoAmount";
  const asks = !thanks && told !== undefined && !closed ? told : undefined;
  return (
    <FundPoolFrame name={name} projectHref={projectHref}>
      {told?.funded ? <p className="text-foreground">{told.funded}</p> : null}
      {thanks ? <Thanks awaitsLock={awaitsLock} projectHref={projectHref} onAgain={onAgain} /> : null}
      {closed && !thanks ? (
        <p className="text-foreground">
          {closedText} It has no monthly amount for {told.month}.
        </p>
      ) : null}
      <dl className="overflow-hidden rounded-lg border border-border bg-card">
        {asks?.ask === "SponsorPays" ? (
          <Row label="Asked for">
            <span className="font-semibold">{asks.amount}</span>
          </Row>
        ) : null}
        {told === undefined || closed ? null : <Row label="Monthly amount">{told.monthly}</Row>}
        <Row label="Vault owner">
          <Address value={owner} label="Vault owner" />
        </Row>
      </dl>
      {asks?.covered ? <p className="text-foreground">{asks.covered}</p> : null}
      {asks?.deadline ? <p className="text-foreground">{asks.deadline}</p> : null}
      {asks !== undefined && awaitsLock ? <p className="text-foreground">{lockText}</p> : null}
      {thanks ? null : reading}
      {notice}
      {deposit ? <Panel title={asks === undefined ? "Your deposit" : asks.ask === "SponsorPays" ? `Deposit for ${asks.months}` : "Add to the pool"}>{deposit}</Panel> : null}
    </FundPoolFrame>
  );
}
