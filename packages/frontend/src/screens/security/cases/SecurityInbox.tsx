// spec/security/privacy.md, "Read authorization comes from the current case roles and is audited before delivery"; spec/frontend/navigation.md, "A private read belongs to the current account and navigation lifetime"; spec/frontend/navigation.md, "An identity refresh applies only within the navigation lifetime that requested it"; spec/frontend/reportDetails.md, "An individual mount or close changes only its own submission"
import { Alert, Button, Field, ListItem, Select, Skeleton, Status } from "@repo/ui";
import { ArrowLeft, Clock, LockKeyhole, RotateCcw } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import type { PageRuntime } from "../../../app/runtime.vibe";
import { SignInPanel } from "../../../app/SignInPanel.tsx";
import { loginHrefFor, useSession } from "../../../app/useSession.ts";
import { useView } from "../../account/useView.ts";
import { run, useMounted } from "../program/hooks.ts";
import { type CaseList, type SecurityCase, caseOf } from "./case.schema.ts";
import { CaseDetail, type PaymentSlot } from "./CaseDetail.tsx";
import { type CaseRows, type CaseRowsSlot, SecurityReports } from "./LinkReports.tsx";
import { utc } from "../program/summary.ts";
import { type ReportFilter, awardShort, badge, caseTitle, filterOption, listPresentation, matchesReport, reportFilters, sectionMessage } from "./labels.ts";
import { RetryButton, StaleNotice } from "./parts.tsx";
import { type CasesRuntime, casesRuntime, loadCases, openCase, recheckSession, watchCases } from "./runtime.vibe";

const casePattern = /^sc_[A-Za-z0-9_-]{8,72}$/u;

export type CasesViewProps = {
  list: CaseList;
  filter: ReportFilter;
  onFilter: (filter: ReportFilter) => void;
  selected: string | null;
  onOpen: (caseId: string | null) => void;
  note: string | null;
  refreshError: string | null;
  onReload: () => void;
  /** The selected case. */
  detail: ReactNode;
  /** The viewer's reports, given the case rows, the filter and the opened case to list beside them. */
  reports?: (slot: CaseRowsSlot) => ReactNode;
};

function Retry({ label, onRetry }: { label: string; onRetry: () => void }) {
  return (
    <Button variant="link" onClick={onRetry}>
      <RotateCcw aria-hidden className="size-4" /> {label}
    </Button>
  );
}

function CaseRow({ record, selected, onOpen, opened }: { record: SecurityCase; selected: boolean; onOpen: () => void; opened: ReactNode }) {
  return (
    <>
      <ListItem
        leading={
          <span className="inline-flex rounded-md bg-info/10 p-2 text-info">
            <LockKeyhole aria-hidden className="size-5" />
          </span>
        }
        title={
          <button type="button" aria-expanded={selected} title={record.id} className="truncate text-left underline-offset-4 hover:underline" onClick={onOpen}>
            {`${record.projectId} · ${caseTitle(record)}`}
          </button>
        }
        detail={selected ? undefined : <span className="whitespace-normal">{record.nextStep}</span>}
        trailing={
          <span className="inline-flex flex-wrap items-center justify-end gap-2">
            <Status presentation={listPresentation(record)} />
            {record.nextStepDueAt && !selected ? (
              <span title="Due" className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                <Clock aria-hidden className="size-3.5" />
                <span className="sr-only">Due </span>
                {utc(record.nextStepDueAt)}
              </span>
            ) : null}
            {record.award && record.terms && !selected ? <Status title="Award" presentation={{ tone: "Neutral", icon: "Wallet", label: awardShort(record) }} /> : null}
          </span>
        }
      />
      {selected ? <li className="flex flex-col gap-3 border-b border-border pb-4 last:border-0">{opened}</li> : null}
    </>
  );
}

/** The viewer's private cases in one list with their reports: a filter for maintainers and the selected case below its row. */
export function CasesView({ list, filter, onFilter, selected, onOpen, note, refreshError, onReload, detail, reports }: CasesViewProps) {
  const maintains = list.programs.some((entry) => entry.roles.includes("security-maintainer"));
  const controls = maintains ? (
    <Field label={<span className="sr-only">Show reports</span>} className="max-w-xs">
      <Select value={filter} onChange={(event) => onFilter(event.target.value as ReportFilter)}>
        {reportFilters.map(([value, label]) => (
          <option key={value} value={value}>
            {filterOption(value, label, list.cases)}
          </option>
        ))}
      </Select>
    </Field>
  ) : null;
  const opened = selected ? (
    <>
      <Button variant="ghost" size="icon" className="self-start" aria-label="Back to reports" title="Back to reports" onClick={() => onOpen(null)}>
        <ArrowLeft aria-hidden className="size-4" />
      </Button>
      {detail}
    </>
  ) : null;
  const rows = (known: ReadonlyArray<string>): CaseRows => {
    const shown = list.cases.filter((record) => !known.includes(record.id) && matchesReport(record, filter));
    return {
      ids: shown.map((record) => record.id),
      rows: shown.map((record) => <CaseRow key={record.id} record={record} selected={selected === record.id} onOpen={() => onOpen(selected === record.id ? null : record.id)} opened={opened} />),
    };
  };
  const listed = rows([]);
  return (
    <div className="flex flex-col gap-6">
      {note ? <p role="status">{note}</p> : null}
      {refreshError ? <StaleNotice error={refreshError} onRetry={onReload} /> : null}
      {list.authorityUnavailable === true ? (
        <p role="status" className="flex items-center gap-2">
          <Status title="Some maintainer access could not be checked" presentation={badge("Partial list", "Caution", "Alert")} />
          <RetryButton label="Retry access check" onRetry={onReload} />
        </p>
      ) : null}
      {reports ? (
        reports({ controls, rows, opened })
      ) : (
        <>
          {controls}
          {listed.ids.length > 0 ? <ul aria-label="Private reports">{listed.rows}</ul> : null}
        </>
      )}
    </div>
  );
}

function scrollBehavior(): ScrollBehavior {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth";
}

function initialCase(): string | null {
  if (typeof location === "undefined") return null;
  const id = new URLSearchParams(location.search).get("case");
  return id !== null && casePattern.test(id) ? id : null;
}

type ContentProps = { runtime: PageRuntime; section: CasesRuntime; owner: string; embedded: boolean; payment?: PaymentSlot };

function InboxContent({ runtime, section, owner, embedded, payment }: ContentProps) {
  useMounted(section, () => loadCases(owner));
  const list = useView(section, watchCases);
  const [filter, setFilter] = useState<ReportFilter>("all");
  const [selected, setSelected] = useState<string | null>(initialCase);
  const [note, setNote] = useState<string | null>(null);
  const pendingScrollRef = useRef<string | null>(selected);
  const scrollDetailRef = (node: HTMLDivElement | null) => {
    if (node === null || pendingScrollRef.current === null || pendingScrollRef.current !== selected) return;
    pendingScrollRef.current = null;
    node.focus({ preventScroll: true });
    node.scrollIntoView({ behavior: scrollBehavior(), block: "start" });
  };
  const reload = () => void run(section, loadCases(owner));
  const open = (caseId: string | null) => {
    setSelected(caseId);
    if (typeof location !== "undefined" && typeof history !== "undefined") {
      const query = new URLSearchParams(location.search);
      if (caseId) query.set("case", caseId);
      else query.delete("case");
      const suffix = query.size > 0 ? `?${query}` : "";
      history.replaceState(history.state, "", `${embedded ? "/inbox" : "/security"}${suffix}`);
    }
    if (caseId) {
      reload();
      if (selected === caseId && typeof document !== "undefined") {
        document.getElementById("security-case-detail")?.scrollIntoView({ behavior: scrollBehavior(), block: "start" });
      } else {
        pendingScrollRef.current = caseId;
      }
    } else {
      pendingScrollRef.current = null;
      void run(section, openCase(owner, null));
    }
  };
  const created = (value: unknown) => {
    const record = caseOf(value);
    if (record) setSelected(record.id);
    setNote("Report saved.");
    reload();
  };
  if (list === undefined || list.status === "loading" || (list.status === "ready" && list.value.viewer.githubId !== owner)) return <Skeleton shape="list" count={2} label="Loading your cases" />;
  switch (list.status) {
    case "problem":
      return (
        <Alert variant="destructive" action={<Retry label="Reload" onRetry={() => void run(section, recheckSession()).then(reload)} />}>
          {sectionMessage(list.message, embedded)}
        </Alert>
      );
    case "failed":
      return (
        <Alert variant="destructive" action={<Retry label="Retry" onRetry={reload} />}>
          {sectionMessage(list.message, embedded)}
        </Alert>
      );
    case "ready":
      return (
        <CasesView
          list={list.value}
          filter={filter}
          onFilter={(next) => {
            setFilter(next);
            open(null);
          }}
          selected={selected}
          onOpen={open}
          note={note}
          refreshError={list.refreshError}
          onReload={reload}
          detail={selected ? <div id="security-case-detail" tabIndex={-1} ref={scrollDetailRef}><CaseDetail key={selected} runtime={section} owner={owner} caseId={selected} payment={payment} /></div> : null}
          reports={(cases) => (
            <SecurityReports
              runtime={runtime}
              section={section}
              owner={owner}
              list={list.value}
              filter={filter}
              selected={selected}
              onOpen={open}
              onCreated={created}
              onReload={reload}
              cases={cases}
              embedded={embedded}
            />
          )}
        />
      );
    default: {
      const _exhaustive: never = list;
      return _exhaustive;
    }
  }
}

export type SecurityInboxProps = {
  runtime: PageRuntime;
  /** Shown inside the Inbox instead of on `/security`. */
  embedded?: boolean;
  /** The payment controls of a case, from the bounty payment screens. */
  payment?: PaymentSlot;
};

/** The signed-in viewer's private security cases, read again whenever the account or its lifetime changes. */
export function SecurityInbox({ runtime, embedded = false, payment }: SecurityInboxProps) {
  const shown = useSession(runtime);
  const section = casesRuntime(runtime);
  const signIn = shown === undefined ? "" : loginHrefFor(shown, embedded ? "/inbox?view=reports" : "/security");
  let body: ReactNode;
  if (shown === undefined || shown.view.status === "checking") body = <Skeleton shape="list" count={2} label="Checking private session" />;
  else if (shown.view.status === "signedIn")
    body = <InboxContent key={shown.view.session.githubId} runtime={runtime} section={section} owner={shown.view.session.githubId} embedded={embedded} payment={payment} />;
  else body = <SignInPanel view={shown.view} href={signIn} />;
  return embedded ? (
    <section aria-label="Private security reports" className="flex flex-col gap-6">
      {body}
    </section>
  ) : (
    body
  );
}
