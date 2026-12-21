// spec/frontend/projections.md, "Monthly and lifetime standings sum the same accepted-work history"; spec/frontend/projections.md, "A project's month shows shares while funded and merged pull requests otherwise"
import type { Effect } from "effect";
import { monthMeasure, type MonthMeasure, type PoolDisplay } from "../../../gen/frontend__projections.ts";
import { retryOnce, useNow, useOnce } from "../../app/hooks.ts";
import type { PageRuntime } from "../../app/runtime.vibe";
import { useShownRead } from "../projects/hooks.ts";
import { ContributorStandings } from "./ContributorStandings.tsx";
import { useStandingHistory } from "./hooks.ts";
import { contributorReads, contributorRuntime } from "./reads.vibe";

export type ProjectStandingsProps = {
  runtime: PageRuntime;
  projectId: string;
  pool: PoolDisplay;
};

type Reads = Effect.Success<ReturnType<typeof contributorReads>>;

function Standings({ reads, projectId, measure, nowMs }: { reads: Reads; projectId: string; measure: MonthMeasure; nowMs: number }) {
  const journal = useShownRead(reads.journal, "all");
  const history = useStandingHistory(journal, projectId);
  return <ContributorStandings compact history={history} measure={measure} period="month" query="" page={1} nowMs={nowMs} />;
}

export function ProjectStandings({ runtime, projectId, pool }: ProjectStandingsProps) {
  const measure = monthMeasure(pool);
  const section = contributorRuntime(runtime);
  const nowMs = useNow();
  const reads = useOnce(section, "reads", () => contributorReads());
  if (reads.status === "done") return <Standings reads={reads.value} projectId={projectId} measure={measure} nowMs={nowMs} />;
  return (
    <ContributorStandings
      compact
      measure={measure}
      history={{ status: reads.status === "running" ? "Loading" : "Failed", value: undefined, onRetry: () => retryOnce(section, "reads") }}
      period="month"
      query=""
      page={1}
      nowMs={nowMs}
    />
  );
}
