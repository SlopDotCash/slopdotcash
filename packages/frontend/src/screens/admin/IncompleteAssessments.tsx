// spec/slopbot/assessmentInbox.md, "Only a matching accepted final outcome at or after the gap resolves it"; spec/slopbot/assessmentInbox.md, "A read captures its actor, project scope and exact registry binding"; spec/slopbot/assessmentInbox.md, "A departed page or changed actor cannot display a late queue response"; spec/slopbot/assessmentInbox.md, "Denial clears the item and uncertain authority is retryable"
import type { IncompleteAssessments as Queue } from "@repo/slopbot/client";
import { Alert, Button, ListItem, Status } from "@repo/ui";
import { Clock, LoaderCircle } from "lucide-react";
import { useState } from "react";
import { formatDateTime } from "../../app/format.ts";
import type { PageRuntime } from "../../app/runtime.vibe";
import { loadAssessmentQueue } from "../../flows/account/assessments.vibe";
import { useMounted } from "../security/program/hooks.ts";

export type IncompleteAssessmentsProps = {
  /** The page shown, once read. */
  queue?: Queue;
  /** When the page was read, in milliseconds since the epoch; retry times are told relative to it. */
  now: number;
  /** The page could not be read. */
  failed?: boolean;
  /** An earlier page exists. */
  hasEarlier?: boolean;
  onEarlier: () => void;
  onMore: (next: string) => void;
  onRetry: () => void;
};

function untilRetry(retryAt: string, now: number): string {
  const minutes = Math.round((Date.parse(retryAt) - now) / 60_000);
  if (minutes <= 0) return "due";
  if (minutes < 60) return `in ${minutes}m`;
  if (minutes < 1440) return `in ${Math.round(minutes / 60)}h`;
  return `in ${Math.round(minutes / 1440)}d`;
}

function Progress({ item, now }: { item: Queue["items"][number]; now: number }) {
  if (item.running) {
    return (
      <span role="img" aria-label="Retrying" title="Retrying" className="inline-flex">
        <LoaderCircle aria-hidden className="size-3.5 motion-safe:animate-spin" />
      </span>
    );
  }
  if (item.retryAt) {
    return (
      <span className="inline-flex items-center gap-1.5">
        <span role="img" aria-label="Next retry" title="Next retry" className="inline-flex">
          <Clock aria-hidden className="size-3.5" />
        </span>
        <time dateTime={item.retryAt} title={formatDateTime(item.retryAt)}>
          {untilRetry(item.retryAt, now)}
        </time>
      </span>
    );
  }
  return <Status presentation={{ tone: "Neutral", icon: "Dot", label: "Queued" }} />;
}

/** Pull requests of the maintained or administered projects whose assessment has not finished, with when each is tried again. */
export function IncompleteAssessments({ queue, now, failed = false, hasEarlier = false, onEarlier, onMore, onRetry }: IncompleteAssessmentsProps) {
  if (!failed && (queue === undefined || (queue.items.length === 0 && !hasEarlier))) return null;
  const next = queue?.next ?? null;
  return (
    <section aria-labelledby="incomplete-assessments" className="flex flex-col gap-2">
      <h2 id="incomplete-assessments" className="text-xl font-semibold text-foreground">
        Incomplete assessments
      </h2>
      {failed ? (
        <Alert variant="destructive" action={<Button variant="outline" size="sm" onClick={onRetry}>Retry</Button>}>
          The assessment queue could not load.
        </Alert>
      ) : null}
      {queue ? (
        <>
          <ul>
            {queue.items.map((item) => (
              <ListItem
                key={`${item.projectId}:${item.repository}:${item.pullRequest}`}
                title={
                  <a href={`https://github.com/${item.repository}/pull/${item.pullRequest}`} aria-label={`${item.projectName}: ${item.repository} #${item.pullRequest}`} className="underline-offset-4 hover:underline">
                    {item.repository} #{item.pullRequest}
                  </a>
                }
                detail={<Progress item={item} now={now} />}
              />
            ))}
          </ul>
          {hasEarlier || next !== null ? (
            <nav aria-label="Incomplete assessment pages" className="flex gap-2">
              {hasEarlier ? (
                <Button variant="outline" size="sm" onClick={onEarlier}>
                  Back
                </Button>
              ) : null}
              {next !== null ? (
                <Button variant="outline" size="sm" onClick={() => onMore(next)}>
                  More
                </Button>
              ) : null}
            </nav>
          ) : null}
        </>
      ) : null}
    </section>
  );
}

type Controls = Omit<IncompleteAssessmentsProps, "queue" | "failed" | "now">;

type QueueRead = { runtime: PageRuntime; actor: string; project: string | null; cursor: string | null; onAccessLost: () => void };

function QueuePage({ runtime, actor, project, cursor, onAccessLost, ...controls }: QueueRead & Controls) {
  const read = useMounted(runtime, () => loadAssessmentQueue(actor, cursor, project));
  if (read.status === "running") return null;
  if (read.status === "failed") return <IncompleteAssessments failed now={0} {...controls} />;
  const shown = read.value;
  switch (shown.kind) {
    case "ready":
      return <IncompleteAssessments queue={shown.queue} now={shown.at} {...controls} />;
    case "refresh":
      return <IncompleteAssessments failed now={0} {...controls} onRetry={onAccessLost} />;
    case "retry":
      return <IncompleteAssessments failed now={0} {...controls} />;
    case "suppressed":
      return null;
    default: {
      const _exhaustive: never = shown;
      return _exhaustive;
    }
  }
}

export type AssessmentQueueProps = {
  runtime: PageRuntime;
  actor: string;
  /** The project whose queue is read; `null` reads every project, which only an administrator is given. */
  project: string | null;
  /** Called when the read says the account's access changed, so the page checks it again. */
  onAccessLost: () => void;
};

/** The assessment queue of `actor` on the administration page or a project's Settings page, read through the queue's own route; a read that outlives its account shows nothing. */
export function AssessmentQueue({ runtime, actor, project, onAccessLost }: AssessmentQueueProps) {
  const [cursor, setCursor] = useState<string | null>(null);
  const [earlier, setEarlier] = useState<ReadonlyArray<string | null>>([]);
  const [reads, setReads] = useState(0);
  const controls: Controls = {
    hasEarlier: earlier.length > 0,
    onEarlier: () => {
      setCursor(earlier.at(-1) ?? null);
      setEarlier(earlier.slice(0, -1));
      setReads(reads + 1);
    },
    onMore: (next) => {
      setEarlier([...earlier, cursor]);
      setCursor(next);
      setReads(reads + 1);
    },
    onRetry: () => setReads(reads + 1),
  };
  return <QueuePage key={reads} runtime={runtime} actor={actor} project={project} cursor={cursor} onAccessLost={onAccessLost} {...controls} />;
}
