// spec/frontend/fundPool.md, "Story: Fund a pool one step at a time"; spec/frontend/fundPool.md, "The page shows the first unfinished step"; spec/frontend/fundPool.md, "A saved deposit request keeps its form open whatever the step"; spec/frontend/fundPool.md, "A month is called ready when nothing is missing, and funded only when pool funding says so"
import { Button, cn, PageHeader, StatusIcon } from "@repo/ui";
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
  share?: ReactNode;
  lock?: ReactNode;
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

export function FundPoolView({ name, projectHref, settingsHref, paused = false, told, reading, notice, onEditAmount, amount, setup, deposit, share, lock }: FundPoolViewProps) {
  const current = told?.steps.find((step) => step.state === "current");
  const heading = told?.heading;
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
      {told?.thisMonth ? (
        <section aria-label="This month" className="flex flex-col gap-2">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-foreground">
            <StatusIcon icon={told.thisMonth.funded ? "Check" : "Clock"} aria-hidden className={cn("size-5 shrink-0", told.thisMonth.funded ? "text-ok" : "text-muted-foreground")} />
            {told.thisMonth.text}
          </h2>
          {told.stopHere ? <p className="text-foreground">{told.stopHere}</p> : null}
        </section>
      ) : null}
      {told?.step === "StepAmount" ? <p className="text-foreground">The pool's money sits in a vault that only your wallet controls. You can take unused money back for a 2% fee.</p> : null}
      {told ? (
        <section aria-label="Steps" className="flex flex-col gap-3">
          <p className="text-sm font-semibold text-foreground">{told.position}</p>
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
      {amount ? <Panel title={current?.id === "StepAmount" && heading ? heading : "Change the monthly amount"}>{amount}</Panel> : null}
      {setup ? <Panel quiet title={heading ?? "Create the vault"}>{setup}</Panel> : null}
      {deposit ? <Panel title={current?.id === "StepDeposit" && heading ? heading : "Your deposit"}>{deposit}</Panel> : null}
      {share ? <Panel title="Someone else is paying? Copy a link">{share}</Panel> : null}
      {lock || told?.lockOpens ? (
        <Panel title={heading ?? "Lock the month"}>
          {told?.lockOpens ? <p className="text-foreground">{told.lockOpens}</p> : null}
          {lock}
        </Panel>
      ) : null}
      {told?.ready ? (
        <Panel title={told.heading}>
          <p className="text-foreground">{told.ready}</p>
          {told.undone ? <p className="text-foreground">{told.undone}</p> : null}
        </Panel>
      ) : null}
      {told?.step === "StepComplete" ? (
        <Button asChild variant="secondary" className="self-start">
          <a href={projectHref}>See the project page</a>
        </Button>
      ) : null}
    </FundPoolFrame>
  );
}

export function Panel({ title, quiet = false, children }: { title: string; quiet?: boolean; children: ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-4">
      {quiet ? null : <h2 className="text-lg font-semibold text-foreground">{title}</h2>}
      {children}
    </section>
  );
}
