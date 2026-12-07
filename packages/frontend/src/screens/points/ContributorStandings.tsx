// spec/frontend/projections.md, "Monthly and lifetime standings sum the same accepted-work history"; spec/points/publication.md, "The published Points name the newest instant their collected work reaches"; spec/ui/pagination.md, "The page stays within the pages that exist"; spec/frontend/requests.md, "Only the current request may publish its validated result"; spec/frontend/projections.md, "A public ranking leaves out the owner accounts and ranks everyone else among themselves"
import { cn, DataState, Leaderboard, type LeaderboardRow, Pagination, sectionTitle, Skeleton } from "@repo/ui";
import { formatDateTime } from "../../app/format.ts";
import type { Shown } from "../home/listing.ts";
import { pageRows, usePages } from "./pages.ts";
import { matching, type Period, type StandingHistory, type StandingRow, standingRows } from "./standings.ts";

export type ContributorStandingsProps = {
  history: Shown<StandingHistory>;
  period: Period;
  query: string;
  page: number;
  onPage?: (page: number) => void;
  compact?: boolean;
  top?: number;
  title?: string;
  fullView?: string;
  updated?: string;
  nowMs: number;
};

const linkClass = "text-primary underline underline-offset-4 hover:decoration-2";

/** @throws {URIError} */
function leaderboardRow(row: StandingRow, compact: boolean): LeaderboardRow {
  const login = encodeURIComponent(row.actor.login);
  return {
    rank: row.rank,
    actor: { login: row.actor.login, href: `/contributors/${login}`, avatarUrl: `https://avatars.githubusercontent.com/${login}?size=80` },
    points: `${row.points.toLocaleString("en-US")}${compact ? " pts" : ""}`,
  };
}

function Rows({ history, period, query, page, onPage, compact, top, nowMs }: Required<Pick<ContributorStandingsProps, "period" | "query" | "page" | "compact" | "nowMs">> & Pick<ContributorStandingsProps, "onPage" | "top"> & { history: StandingHistory | undefined }) {
  const size = top ?? (compact ? 10 : 25);
  const rows = history === undefined ? [] : matching(standingRows(history, period, nowMs), query, (row) => row.actor.login);
  const [pages, send] = usePages(page, history === undefined ? undefined : rows.length, size, onPage);
  return (
    <>
      {history?.collectedThrough ? (
        <p className="text-sm text-muted-foreground">
          Counts work through <time dateTime={history.collectedThrough}>{formatDateTime(history.collectedThrough)}</time>
        </p>
      ) : null}
      <Leaderboard label="Contributor standings table" rows={pageRows(rows, pages, size).map((row) => leaderboardRow(row, compact))} />
      {rows.length === 0 ? <p className="text-muted-foreground">No results</p> : null}
      {top === undefined ? <Pagination state={pages} onSend={send} label="Contributor standings pages" /> : null}
    </>
  );
}

export function ContributorStandings({ history, period, query, page, onPage, compact = false, top, title = "Contributor standings", fullView, updated, nowMs }: ContributorStandingsProps) {
  return (
    <section aria-label={title} className={cn("flex flex-col gap-4", compact && "gap-6 rounded-xl border border-border p-8 max-md:p-5")}>
      {compact ? (
        <div className="flex flex-wrap items-baseline justify-between gap-4">
          <div className="flex flex-col gap-1">
            <h2 className={sectionTitle}>{title}</h2>
            {updated ? <p className="text-sm text-muted-foreground">{updated}</p> : null}
          </div>
          {fullView ? (
            <a href={fullView} className={linkClass}>
              All contributors
            </a>
          ) : null}
        </div>
      ) : null}
      <DataState status={history.status} onRetry={history.onRetry} retryLabel="Retry points" skeleton={<Skeleton shape="table" count={compact ? 5 : 10} />}>
        <Rows key={`${period}\n${query}`} history={history.value} period={period} query={query} page={page} onPage={onPage} compact={compact} top={top} nowMs={nowMs} />
      </DataState>
    </section>
  );
}
