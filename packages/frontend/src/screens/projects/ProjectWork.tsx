// spec/frontend/routes.md, "A fragment destination opens its section and stays aligned until it settles or the reader takes over"; spec/frontend/rankedSnapshot.md, "A candidate check records score and payment results separately"; spec/frontend/snapshotCache.md, "A cached snapshot is fresh for 60 seconds, stale 8 hours after generation, and a failed read retries once after 400 ms unless aborted"; spec/frontend/views.md, "Suggested work lists the wanted issues first, unclaimed before taken, at most ten, and a failed wanted read leaves the suggestions as before"; spec/ui/status.md, "Read states show loading, emptiness, staleness and failure differently"; spec/backend/wantedItems.md, "The public list serves a project's open items, newest first, at most 50"
import { type WantedItem, wantedAnchor, wantedLinkLabel } from "@repo/backend/client";
import type { WorkItem } from "@repo/points/client";
import { Alert, Button, cn, DataState, ExternalLink, focusRing, sectionTitle, Skeleton } from "@repo/ui";
import { ChevronDown, CircleDot, GitPullRequest, Star } from "lucide-react";
import { type ReactNode, useState } from "react";
import { snapshotErrorShown, type WantedRead } from "../../../gen/frontend__views.ts";
import { formatDateTime } from "../../app/format.ts";
import { useAddress } from "../../app/useAddress.ts";
import { targetIdOf } from "../../platform/hashScroll.ts";
import { type ShownWanted, workShown } from "./summary.ts";

export type WorkShown =
  | { readonly status: "loading" }
  | { readonly status: "failed" }
  | { readonly status: "ready"; readonly items: ReadonlyArray<WorkItem>; readonly generatedAt: string; readonly stale: boolean; readonly refreshFailed: boolean };

export type ProjectWorkProps = {
  /** The suggested work from the public snapshot, without the wanted issues listed above it. */
  work: WorkShown;
  /** The project's wanted issues from the merge activity read, in the order they are listed. */
  wanted: { readonly read: WantedRead; readonly issues: ReadonlyArray<ShownWanted> };
  items: ReadonlyArray<WantedItem>;
  /** Reads the snapshot again. */
  onRetry: () => void;
};

type Row = { readonly id: string; readonly issue: boolean; readonly number: number; readonly title: string; readonly url: string; readonly note: "Wanted" | "Wanted · PR open" | null };

/** @throws {never} */
function rowsOf(wanted: ReadonlyArray<ShownWanted>, items: ReadonlyArray<WorkItem>): ReadonlyArray<Row> {
  return [
    ...wanted.map((issue) => ({ id: `wanted:${issue.url}`, issue: true, number: issue.number, title: issue.title, url: issue.url, note: issue.openPullRequests > 0 ? ("Wanted · PR open" as const) : ("Wanted" as const) })),
    ...items.map((item) => ({ id: item.id, issue: item.kind === "issue", number: item.number, title: item.title, url: item.url, note: null })),
  ];
}

function WorkLink({ row }: { row: Row }) {
  const kind = row.issue ? "Issue" : "PR";
  const Icon = row.note ? Star : row.issue ? CircleDot : GitPullRequest;
  return (
    <ExternalLink href={row.url} className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 py-3 hover:bg-accent motion-safe:transition-colors motion-safe:duration-fast motion-safe:ease-standard">
      <Icon aria-hidden className="size-4.5 shrink-0 text-primary-hover" />
      <span className="min-w-0 flex-1 break-words text-foreground underline underline-offset-4">{row.title}</span>
      <span className="shrink-0 text-xs whitespace-nowrap text-muted-foreground max-sm:w-full max-sm:pl-7.5">
        {row.note ? `${row.note} · ` : ""}
        {kind} #{row.number}
      </span>
    </ExternalLink>
  );
}

function SlopItem({ item }: { item: WantedItem }) {
  return (
    <details className="group">
      <summary id={wantedAnchor(item.number)} className={cn(focusRing, "flex min-h-11 cursor-pointer list-none items-center gap-3 rounded-sm py-3 hover:bg-accent motion-safe:transition-colors motion-safe:duration-fast motion-safe:ease-standard")}>
        <Star aria-hidden className="size-4.5 shrink-0 text-primary-hover" />
        <span className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <span className="min-w-0 break-words text-foreground">{item.title}</span>
          <span className="min-w-0 break-words text-xs text-muted-foreground">Wanted on Slop · {item.repository}</span>
        </span>
        <ChevronDown aria-hidden className="size-4 shrink-0 text-muted-foreground group-open:rotate-180 motion-safe:transition-transform motion-safe:duration-fast motion-safe:ease-standard" />
      </summary>
      <div className="flex flex-col gap-2 pb-4 pl-7.5 text-sm">
        <p className="break-words whitespace-pre-wrap text-foreground">{item.description}</p>
        <code className="break-all text-xs text-muted-foreground">
          {wantedLinkLabel}: {item.link}
        </code>
      </div>
    </details>
  );
}

function Expandable<T>({ entries, render, empty, reveal = false }: { entries: ReadonlyArray<T>; render: (entry: T) => { readonly key: string; readonly node: ReactNode }; empty: ReactNode; reveal?: boolean }) {
  const [opened, setOpened] = useState(false);
  const expanded = opened || reveal;
  if (!entries.length) return empty;
  return (
    <>
      <ul className="flex flex-col">
        {(expanded ? entries : entries.slice(0, workShown)).map((entry) => {
          const { key, node } = render(entry);
          return (
            <li key={key} className="border-t border-border">
              {node}
            </li>
          );
        })}
      </ul>
      {!expanded && entries.length > workShown ? (
        <Button variant="outline" className="self-start" onClick={() => setOpened(true)}>
          Show all {entries.length}
        </Button>
      ) : null}
    </>
  );
}

function WorkList({ rows, empty }: { rows: ReadonlyArray<Row>; empty: boolean }) {
  return <Expandable entries={rows} render={(row) => ({ key: row.id, node: <WorkLink row={row} /> })} empty={empty ? <p className="text-muted-foreground">Nothing open</p> : null} />;
}

/** Suggested work: the wanted items posted on Slop first, then the maintainers' wanted issues, then the public snapshot's suggestions; GitHub stays the authority for taking it. */
export function ProjectWork({ work, wanted, items, onRetry }: ProjectWorkProps) {
  const target = targetIdOf(new URL(useAddress(), "https://slop.invalid").hash);
  const reveal = items.slice(workShown).some((item) => wantedAnchor(item.number) === target);
  const empty = items.length === 0;
  return (
    <section aria-label="Suggested work" className="flex flex-col gap-7">
      <h2 className={sectionTitle}>Suggested work</h2>
      <Expandable reveal={reveal} entries={items} render={(item) => ({ key: `slop:${item.number}`, node: <SlopItem item={item} /> })} empty={null} />
      {work.status === "loading" ? (
        <Skeleton shape="list" count={5} label="Loading work" />
      ) : work.status === "failed" ? (
        snapshotErrorShown(true, wanted.read) ? (
          <Alert
            variant="destructive"
            action={
              <Button variant="outline" size="sm" onClick={onRetry}>
                Retry
              </Button>
            }
          >
            Work unavailable.
          </Alert>
        ) : (
          <WorkList rows={rowsOf(wanted.issues, [])} empty={empty} />
        )
      ) : (
        <DataState
          status={work.stale || work.refreshFailed ? "Stale" : "Current"}
          updatedAt={<time dateTime={work.generatedAt}>{formatDateTime(work.generatedAt)}</time>}
          onRetry={work.refreshFailed ? onRetry : undefined}
        >
          <WorkList rows={rowsOf(wanted.issues, work.items)} empty={empty} />
        </DataState>
      )}
    </section>
  );
}
