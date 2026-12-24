// spec/frontend/projections.md, "Monthly and lifetime standings sum the same accepted-work history"; spec/frontend/projections.md, "A project's month shows shares while funded and merged pull requests otherwise"; spec/points/publication.md, "The published Points name the newest instant their collected work reaches"; spec/ui/pagination.md, "The page stays within the pages that exist"; spec/frontend/requests.md, "Only the current request may publish its validated result"; spec/frontend/projections.md, "A public ranking leaves out the owner accounts and ranks everyone else among themselves"
import { cn, DataState, Leaderboard, type LeaderboardRow, Pagination, sectionTitle, Skeleton } from "@repo/ui";
import { type MonthMeasure, shareBasisPoints } from "../../../gen/frontend__projections.ts";
import { formatDateTime } from "../../app/format.ts";
import type { Shown } from "../home/listing.ts";
import { pageRows, usePages } from "./pages.ts";
import { matching, type Period, periodTotal, type StandingHistory, type StandingRow, standingRows } from "./standings.ts";

export type ContributorStandingsProps = {
  history: Shown<StandingHistory>;
  measure: MonthMeasure;
  period: Period;
  query: string;
  page: number;
  onPage?: (page: number) => void;
  compact?: boolean;
  nowMs: number;
};

const copy = {
  ShareOfWork: {
    title: "This month's shares",
    column: "Share so far",
    note: "Each person's share of this month's accepted work so far. A funded month's pool is split by these shares when the month closes. They change as work is merged and sized, and the final split can differ.",
  },
  MergedPullRequests: { title: "Contributors this month", column: "Merged PRs", note: "People with a pull request merged this month." },
} as const satisfies Record<MonthMeasure, { title: string; column: string; note: string }>;

/** @throws {never} */
function shareText(basisPoints: number): string {
  const tenths = Math.floor(basisPoints / 10);
  return tenths === 0 ? "<0.1%" : `${Math.floor(tenths / 10)}.${tenths % 10}%`;
}

/** @throws {URIError} */
function leaderboardRow(row: StandingRow, measure: MonthMeasure, total: number): LeaderboardRow {
  const login = encodeURIComponent(row.actor.login);
  return {
    rank: row.rank,
    actor: { login: row.actor.login, href: `/contributors/${login}`, avatarUrl: `https://avatars.githubusercontent.com/${login}?size=80` },
    points: measure === "ShareOfWork" ? shareText(shareBasisPoints(row.points, total)) : row.points.toLocaleString("en-US"),
  };
}

function Rows({ history, measure, period, query, page, onPage, compact, nowMs }: Required<Pick<ContributorStandingsProps, "measure" | "period" | "query" | "page" | "compact" | "nowMs">> & Pick<ContributorStandingsProps, "onPage"> & { history: StandingHistory | undefined }) {
  const size = compact ? 10 : 25;
  const rows = history === undefined ? [] : matching(standingRows(history, period, nowMs, measure === "MergedPullRequests" ? "merged" : "points"), query, (row) => row.actor.login);
  const total = history === undefined ? 0 : periodTotal(history, period, nowMs);
  const [pages, send] = usePages(page, history === undefined ? undefined : rows.length, size, onPage);
  return (
    <>
      <p className="text-sm text-muted-foreground">{copy[measure].note}</p>
      {history?.collectedThrough ? (
        <p className="text-sm text-muted-foreground">
          Counts work through <time dateTime={history.collectedThrough}>{formatDateTime(history.collectedThrough)}</time>
        </p>
      ) : null}
      <Leaderboard label="Contributor standings table" headings={{ rank: "Rank", actor: "Contributor", points: copy[measure].column, share: "Share" }} rows={pageRows(rows, pages, size).map((row) => leaderboardRow(row, measure, total))} />
      {rows.length === 0 ? <p className="text-muted-foreground">No results</p> : null}
      <Pagination state={pages} onSend={send} label="Contributor standings pages" />
    </>
  );
}

export function ContributorStandings({ history, measure, period, query, page, onPage, compact = false, nowMs }: ContributorStandingsProps) {
  return (
    <section aria-label={copy[measure].title} className={cn("flex flex-col gap-4", compact && "gap-6 rounded-xl border border-border p-8 max-md:p-5")}>
      {compact ? <h2 className={sectionTitle}>{copy[measure].title}</h2> : null}
      <DataState status={history.status} onRetry={history.onRetry} retryLabel="Retry points" skeleton={<Skeleton shape="table" count={compact ? 5 : 10} />}>
        <Rows key={`${measure}\n${period}\n${query}`} history={history.value} measure={measure} period={period} query={query} page={page} onPage={onPage} compact={compact} nowMs={nowMs} />
      </DataState>
    </section>
  );
}
