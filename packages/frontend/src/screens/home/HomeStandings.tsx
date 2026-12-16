// spec/frontend/presentation.md, "Home shows the top ten public contributors only while the standings were collected within the last 36 hours"; spec/frontend/projections.md, "A public ranking leaves out the owner accounts and ranks everyone else among themselves"
import { type CollectedThrough, homeStandingsTop, homeStandingsView, type UpdatedAgo } from "../../../gen/frontend__presentation.ts";
import type { StandingsSummary } from "../../reads/points.vibe";
import { ContributorStandings } from "../points/ContributorStandings.tsx";
import { standingRows, summaryHistory } from "../points/standings.ts";
import type { Shown } from "./listing.ts";

export type HomeStandingsProps = {
  summary: Shown<StandingsSummary>;
  nowMs: number;
};

/** @throws {never} */
export function updatedText(updated: UpdatedAgo): string {
  switch (updated.tag) {
    case "MinutesAgo":
      return Number.isSafeInteger(updated.minutes) && updated.minutes >= 0 ? `Updated ${updated.minutes} min ago` : "Updated recently";
    case "HoursAgo":
      return Number.isSafeInteger(updated.hours) && updated.hours >= 0 ? `Updated ${updated.hours} h ago` : "Updated recently";
    default: {
      const _exhaustive: never = updated;
      return _exhaustive;
    }
  }
}

/** @throws {never} */
function collectedOf(summary: StandingsSummary | undefined): CollectedThrough {
  return summary?.collectedThroughMs === undefined ? { tag: "CollectionUnknown" } : { tag: "CollectedAt", atMs: summary.collectedThroughMs };
}

export function HomeStandings({ summary, nowMs }: HomeStandingsProps) {
  const history = summary.value === undefined ? undefined : summaryHistory(summary.value.contributors);
  const contributors = history === undefined ? 0 : standingRows(history, "lifetime", nowMs).length;
  const view = homeStandingsView(summary.status, collectedOf(summary.value), nowMs, contributors);
  if (view.tag === "StandingsHidden") return null;
  return (
    <section id="leaderboard" className="pb-24">
      <ContributorStandings compact top={homeStandingsTop} title="Top contributors" fullView="/points" updated={updatedText(view.updated)} history={{ status: summary.status, value: history }} period="lifetime" query="" page={1} nowMs={nowMs} />
    </section>
  );
}
