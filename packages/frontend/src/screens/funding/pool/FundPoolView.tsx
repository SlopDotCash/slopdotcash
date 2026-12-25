// spec/frontend/fundPool.md, "Story: Fund a pool one step at a time"; spec/frontend/fundPool.md, "The page shows the first unfinished step"; spec/frontend/fundPool.md, "A saved deposit request keeps its form open whatever the step"
import { Button, cn, PageHeader, Status, StatusIcon } from "@repo/ui";
import type { ReactNode } from "react";
import { pageShellClass } from "../../../app/PageShell.tsx";
import type { ShownStep, Told } from "./steps.ts";

const page = pageShellClass("md", "6");

export type FundPoolFrameProps = {
  name?: string;
  projectHref?: string;
  children?: ReactNode;
};

export function FundPoolFrame({ name, projectHref, children }: FundPoolFrameProps) {
  return (
    <main className={page}>
      {name !== undefined && projectHref !== undefined ? (
        <nav aria-label="Breadcrumb" className="text-sm">
          <a href={projectHref} className="text-muted-foreground hover:text-foreground">
            {name}
          </a>
        </nav>
      ) : null}
      <PageHeader title={name === undefined ? "Fund this pool" : `Fund ${name}'s pool`} />
      {children}
    </main>
  );
}

export type FundPoolViewProps = {
  name: string;
  projectHref: string;
  settingsHref: string;
  paused?: boolean;
  told?: Told;
  reading?: ReactNode;
  notice?: ReactNode;
  onEditAmount?: () => void;
  amount?: ReactNode;
  setup?: ReactNode;
  deposit?: ReactNode;
  lock?: ReactNode;
};

const headings: Readonly<Record<ShownStep["id"], string>> = {
  StepAmount: "Choose the monthly amount",
  StepWallet: "Connect and confirm your wallet",
  StepVault: "Create the vault",
  StepDeposit: "Deposit the money",
  StepLock: "Lock the month",
};

function StepRow({ step, index, onEdit }: { step: ShownStep; index: number; onEdit?: () => void }) {
  const current = step.state === "current";
  return (
    <li aria-current={current ? "step" : undefined} className={cn("flex items-start gap-3 border-b border-border px-4 py-3 last:border-0", current ? "bg-muted" : undefined)}>
      <span aria-hidden={step.state !== "done"} className={cn("-my-0.5 grid size-6 shrink-0 place-items-center rounded-full border font-mono text-xs tabular-nums", current ? "border-primary bg-primary text-primary-foreground" : step.state === "done" ? "border-ok text-ok" : "border-input text-muted-foreground")}>
        {step.state === "done" ? <StatusIcon icon="Check" role="img" aria-label="Done" className="size-3.5" /> : index + 1}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5 sm:flex-row sm:gap-4">
        <span className={cn("text-sm font-semibold sm:w-20 sm:shrink-0", step.state === "later" ? "text-muted-foreground" : "text-foreground")}>{step.label}</span>
        <span className={cn("min-w-0 text-sm wrap-anywhere", current ? "text-foreground" : "text-muted-foreground")}>{step.detail}</span>
      </div>
      {onEdit ? (
        <Button variant="link" size="sm" aria-label="Edit the monthly amount" onClick={onEdit}>
          Edit
        </Button>
      ) : null}
    </li>
  );
}

export function FundPoolView({ name, projectHref, settingsHref, paused = false, told, reading, notice, onEditAmount, amount, setup, deposit, lock }: FundPoolViewProps) {
  const current = told?.steps.find((step) => step.state === "current");
  return (
    <FundPoolFrame name={name} projectHref={projectHref}>
      {paused ? (
        <p className="text-sm text-foreground">
          This project is paused, so it is not listed yet. You can still set up and fund its pool now.{" "}
          <a href={settingsHref} className="text-primary underline underline-offset-4">
            See what is left
          </a>
        </p>
      ) : null}
      {told?.funded ? <Status presentation={{ tone: "Positive", icon: "Check", label: told.funded }} /> : null}
      {told ? (
        <section aria-label="Steps" className="flex flex-col gap-3">
          <p className="text-sm font-semibold text-foreground">{told.ready === undefined ? told.position : "All steps are done"}</p>
          <ol className="overflow-hidden rounded-lg border border-border bg-card">
            {told.steps.map((step, index) => (
              <StepRow key={step.id} step={step} index={index} onEdit={step.id === "StepAmount" && step.state === "done" ? onEditAmount : undefined} />
            ))}
          </ol>
          {told.deadline ? <p className="text-sm text-foreground">{told.deadline}</p> : null}
        </section>
      ) : null}
      {reading}
      {notice}
      {amount ? <Panel title={current?.id === "StepAmount" ? headings.StepAmount : "Change the monthly amount"}>{amount}</Panel> : null}
      {setup ? <Panel quiet title={current?.id === "StepWallet" ? headings.StepWallet : headings.StepVault}>{setup}</Panel> : null}
      {deposit ? <Panel title={current?.id === "StepDeposit" ? headings.StepDeposit : "Your deposit"}>{deposit}</Panel> : null}
      {lock || told?.lockOpens ? (
        <Panel title={headings.StepLock}>
          {told?.lockOpens ? <p className="text-foreground">{told.lockOpens}</p> : null}
          {lock}
        </Panel>
      ) : null}
      {told?.ready ? (
        <Panel title={told.ready}>
          <p className="text-foreground">{told.undone ?? "There is nothing more to do."}</p>
          <Button asChild variant="secondary" className="self-start">
            <a href={projectHref}>See the project page</a>
          </Button>
        </Panel>
      ) : null}
    </FundPoolFrame>
  );
}

function Panel({ title, quiet = false, children }: { title: string; quiet?: boolean; children: ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-4">
      {quiet ? null : <h2 className="text-lg font-semibold text-foreground">{title}</h2>}
      {children}
    </section>
  );
}
