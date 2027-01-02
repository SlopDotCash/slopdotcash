// spec/frontend/fundPool.md, "A project that is not on Slop tells its owner what is missing and anybody else only that it is not here"; spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates"; spec/backend/listing.md, "A restricted project is closed on every public route and a paused one stays listed"; spec/frontend/projections.md, "Pool funding is Funded, Withdrawn or points only"; spec/frontend/projections.md, "A project's month shows shares while funded and merged pull requests otherwise"; spec/frontend/rankedSnapshot.md, "A candidate check records score and payment results separately"; spec/frontend/poolListing.md, "A project left out of the lists still opens by direct link and says why"; spec/frontend/projections.md, "A monthly pool shows its amount only while its vaults fund the month, and a listing whose funding read failed says so"; spec/frontend/views.md, "A project card shows one reward variant per registry policy, and a paid bounty-only program replaces ordinary work on cards"; spec/frontend/views.md, "Suggested work lists the wanted issues first, unclaimed before taken, at most ten, and a failed wanted read leaves the suggestions as before"; spec/backend/intakeCap.md, "The lists leave a paused project out, its page says why, and a failed read lists it as before"; spec/frontend/views.md, "A published maintainer share shows this month's share, and next month's while a change waits"; spec/frontend/ownerMonthly.md, "The funds view is loading, error or ready for the current owner only"; spec/backend/wantedItems.md, "The public list serves a project's open items, newest first, at most 50"; spec/frontend/projectFeed.md, "The feed section shows only for a listed project whose read succeeded with a post, and a project off the list is never asked for"; spec/settlement/prizePots.md, "A pot is an external prize's contributor pool when it splits that project's work over its event"
import { Alert, Button, cn, DataState, PageHeader, shell, Skeleton } from "@repo/ui";
import type { Effect } from "effect";
import { useState } from "react";
import { feedRequested } from "../../../gen/frontend__projectFeed.ts";
import { reviewBudgetShown } from "../../../gen/frontend__views.ts";
import type { PageProps } from "../../app/pages.ts";
import { FundItLink, NotOnSlop } from "../../app/NotOnSlop.tsx";
import type { PageRuntime } from "../../app/runtime.vibe";
import { useSession } from "../../app/useSession.ts";
import { formatRewardMinor } from "../../kernels/assetText.ts";
import { hasBountyOverview } from "../../kernels/rewardSummary.ts";
import { pageOrigin } from "../../platform/environment.ts";
import { actorNumber } from "../../session/session.vibe";
import { maintainerShareLines } from "../../projections/maintainerShare.ts";
import { findProject, loadRegistry, type RegistryBoot } from "../../reads/registry.vibe";
import { BountyFunding, BountyIntroduction, type BountyProject, bountyProjectOf } from "../funding/awards/index.ts";
import { poolKindOf } from "../funding/pool/poolKind.ts";
import { ProjectStandings } from "../points/index.ts";
import { EventPools } from "../prizes/index.ts";
import { FundedMeter } from "../cycles/CycleAllocation.tsx";
import { copyText } from "../home/prompt.vibe";
import type { NetworkPays } from "../public/funding.ts";
import { retryOnce, type Settled, useMounted, useNow, useOnce } from "../../app/hooks.ts";
import { managementAccess } from "../security/settings/runtime.vibe";
import { FundsAndAwards } from "./FundsAndAwards.tsx";
import { useShownRead } from "./hooks.ts";
import { clearanceOf, ProjectInstallPanel } from "./ProjectInstallPanel.tsx";
import { MergeActivity } from "./MergeActivity.tsx";
import { Participation } from "./Participation.tsx";
import { PaymentHistory } from "./PaymentHistory.tsx";
import { ProjectFeed } from "./ProjectFeed.tsx";
import { ownerDescription } from "../home/listing.ts";
import { ProjectHeader } from "./ProjectHeader.tsx";
import { ProjectLinks } from "./ProjectLinks.tsx";
import { ProjectNav } from "./ProjectNav.tsx";
import { ProjectWork, type WorkShown } from "./ProjectWork.tsx";
import { projectOf, type ShownProject } from "./project.schema.ts";
import { loadWork, projectMessages, type ProjectRuntime, projectName, projectReads, projectRuntime, type RepositoryRegistryOf, type Work } from "./reads.vibe";
import { RewardSummary } from "./RewardSummary.tsx";
import { awardMonths, projectCycles, projectFunding, projectHeldOrOutOfRotation, projectListing, type ShownWanted, suggestedWork, wantedReadOf } from "./summary.ts";

export type ProjectPageProps = PageProps & {
  networkPays: NetworkPays;
  repositoryRegistry: RepositoryRegistryOf;
};

type Reads = Effect.Success<ReturnType<typeof projectReads>>;

type Found = {
  runtime: PageRuntime;
  project: ShownProject;
  boot: RegistryBoot;
  reads: Reads;
  networkPays: NetworkPays;
  repositoryRegistry: RepositoryRegistryOf;
};

const pageClass = cn(shell, "flex flex-1 flex-col gap-16 pt-10 pb-8");

function Loading() {
  return (
    <main className={pageClass} aria-busy="true">
      <DataState
        status="Loading"
        skeleton={
          <>
            <Skeleton className="h-12 w-1/2" />
            <Skeleton shape="metrics" />
            <Skeleton shape="list" count={5} />
          </>
        }
      />
    </main>
  );
}

export function ProjectNotFound({ segment }: { segment: string }) {
  return (
    <NotOnSlop className={pageClass}>
      <FundItLink segment={segment} />
    </NotOnSlop>
  );
}

export function ProjectsUnavailable({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <main className={pageClass}>
      <PageHeader title="Projects are unavailable" />
      <Alert
        variant="destructive"
        action={
          <Button variant="outline" size="sm" onClick={onRetry ?? (() => location.reload())}>
            Try again
          </Button>
        }
      >
        {message}
      </Alert>
      <p>
        <a href="/login" className="text-primary underline underline-offset-4 hover:decoration-2">
          Sign in
        </a>{" "}
        ·{" "}
        <a href="/account" className="text-primary underline underline-offset-4 hover:decoration-2">
          Account
        </a>
      </p>
    </main>
  );
}

function ProjectTop({ project, boot, reads, networkPays, nowMs }: Pick<Found, "project" | "boot" | "reads" | "networkPays"> & { nowMs: number }) {
  const pool = useShownRead(reads.pool, "all");
  const read = { status: pool.status, vaults: pool.value?.get(project.id) };
  const funding = projectFunding({ project, read, networkPays, nowMs });
  const record = findProject(boot, project.id);
  const shareNotice = record === undefined ? null : (maintainerShareLines(record, new Date(nowMs))?.notice ?? null);
  return (
    <>
      <ProjectHeader project={{ ...project, description: ownerDescription({ description: project.description, funding: funding.facts, rewardAsset: project.rewardAsset }) }} />
      <RewardSummary project={project} funding={funding} shareNotice={shareNotice} />
    </>
  );
}

function Contributors({ runtime, project, reads, networkPays, nowMs }: Pick<Found, "runtime" | "project" | "reads" | "networkPays"> & { nowMs: number }) {
  const pool = useShownRead(reads.pool, "all");
  const funding = projectFunding({ project, read: { status: pool.status, vaults: pool.value?.get(project.id) }, networkPays, nowMs });
  return (
    <div id="contributors">
      <ProjectStandings runtime={runtime} projectId={project.id} pool={funding.display} />
    </div>
  );
}

function MergeLine({ project, reads, nowMs }: Pick<Found, "project" | "reads"> & { nowMs: number }) {
  const merge = useShownRead(reads.merge, "all");
  return <MergeActivity project={project} merge={merge} nowMs={nowMs} />;
}

function Feed({ runtime, project, reads }: Pick<Found, "runtime" | "project" | "reads">) {
  return <ProjectFeed runtime={runtime} projectId={project.id} feed={useShownRead(reads.feed, project.id)} />;
}

function Install({ runtime, project, reads, networkPays, nowMs }: Pick<Found, "runtime" | "project" | "reads" | "networkPays"> & { nowMs: number }) {
  const discovery = useShownRead(reads.discovery, "all");
  const merge = useShownRead(reads.merge, "all");
  const pool = useShownRead(reads.pool, "all");
  return (
    <ProjectInstallPanel
      key={project.id}
      project={project}
      clearance={clearanceOf(discovery, project.id)}
      listing={projectListing({ project, read: { status: pool.status, vaults: pool.value?.get(project.id) }, networkPays, nowMs })}
      held={projectHeldOrOutOfRotation(project, merge, nowMs)}
      origin={pageOrigin()}
      onCopy={(text) => runtime.runPromise(copyText(text))}
    />
  );
}

function workOf(read: Settled<Work>, project: ShownProject, wanted: ReadonlyArray<ShownWanted>): WorkShown {
  if (read.status === "running") return { status: "loading" };
  if (read.status === "failed") return { status: "failed" };
  const { board, stale, refreshFailed } = read.value;
  return { status: "ready", items: suggestedWork(board.snapshot.workQueue, project, wanted), generatedAt: board.snapshot.generatedAt, stale, refreshFailed };
}

function WorkRead({ section, project, boot, reads, repositoryRegistry, force, onRetry }: Pick<Found, "project" | "boot" | "reads" | "repositoryRegistry"> & { section: ProjectRuntime; force: boolean; onRetry: () => void }) {
  const read = useMounted(section, () => loadWork(boot, repositoryRegistry, force));
  const wanted = wantedReadOf(project, useShownRead(reads.merge, "all"));
  const items = useShownRead(reads.wanted, project.id);
  return <ProjectWork work={workOf(read, project, wanted.issues)} wanted={wanted} items={items.value?.items ?? []} onRetry={onRetry} />;
}

function SuggestedWork(props: Pick<Found, "project" | "boot" | "reads" | "repositoryRegistry"> & { section: ProjectRuntime }) {
  const [attempt, setAttempt] = useState(0);
  return <WorkRead key={attempt} {...props} force={attempt > 0} onRetry={() => setAttempt((count) => count + 1)} />;
}

function History({ runtime, project, reads, networkPays, nowMs }: Pick<Found, "runtime" | "project" | "reads" | "networkPays"> & { nowMs: number }) {
  const cycles = useShownRead(reads.cycles, "index");
  const direct = useShownRead(reads.direct, `project:${project.id}`);
  const listed = cycles.value?.cycles ?? [];
  const externalPrize = project.reward.kind === "external-prize-share";
  return (
    <>
      <FundsAndAwards runtime={runtime} project={project} awardMonths={awardMonths(listed, project.id)} networkPays={networkPays} />
      <PaymentHistory
        project={{ id: project.id, slug: project.slug, name: project.name, externalPrize }}
        cycles={{ ...cycles, value: cycles.value === undefined ? undefined : projectCycles(listed, project.id) }}
        direct={direct}
        nowMs={nowMs}
      />
    </>
  );
}

function ManagedBountyFunding({ runtime, project, githubId }: { runtime: PageRuntime; project: BountyProject; githubId: string }) {
  const access = useMounted(runtime, () => managementAccess(project.id, githubId));
  const manages = access.status === "done" && access.value.kind === "done";
  return <BountyFunding project={project} manager={manages ? { account: actorNumber(githubId), githubId } : undefined} />;
}

function ProjectBountyFunding({ runtime, project }: { runtime: PageRuntime; project: BountyProject }) {
  const shown = useSession(runtime);
  if (shown?.view.status !== "signedIn") return <BountyFunding project={project} />;
  const { githubId } = shown.view.session;
  return <ManagedBountyFunding key={`${project.id}:${githubId}`} runtime={runtime} project={project} githubId={githubId} />;
}

function BountyOverview({ runtime, project, boot, reads, networkPays }: Pick<Found, "runtime" | "project" | "boot" | "reads" | "networkPays">) {
  const nowMs = useNow();
  const bounty = bountyProjectOf(project.record);
  if (bounty === undefined) return <ProjectsUnavailable message="This project's security bounty terms could not be read." />;
  return (
    <main className={pageClass} data-ui-reveal="">
      <BountyIntroduction
        project={bounty}
        header={
          <>
            <ProjectTop project={project} boot={boot} reads={reads} networkPays={networkPays} nowMs={nowMs} />
            <ProjectLinks record={project.record} />
          </>
        }
        origin={pageOrigin()}
        onCopy={(text) => runtime.runPromise(copyText(text))}
      />
      <ProjectBountyFunding runtime={runtime} project={bounty} />
    </main>
  );
}

function ProjectOverview({ section, ...found }: Found & { section: ProjectRuntime }) {
  const { runtime, project, boot, reads, networkPays, repositoryRegistry } = found;
  const nowMs = useNow();
  const active = project.status === "active";
  const successor = project.participation?.state === "archived" ? projectName(boot, project.participation.successorProjectId) : undefined;
  const budget = project.reward.reviewBudget;
  return (
    <main className={pageClass} data-ui-reveal="">
      <section className="flex flex-col gap-4">
        <ProjectNav runtime={runtime} project={{ id: project.id, slug: project.slug, kind: poolKindOf(project), listedAccount: project.steward.github.actorId }} current="overview" />
        <ProjectTop project={project} boot={boot} reads={reads} networkPays={networkPays} nowMs={nowMs} />
        <ProjectLinks record={project.record} />
        {active ? <MergeLine project={project} reads={reads} nowMs={nowMs} /> : null}
        {budget && reviewBudgetShown(budget.fundingState === "committed") ? (
          <p>
            <FundedMeter label="Reviews" fundedMinor={budget.committedMinor} funded={formatRewardMinor(budget.committedMinor)} cap={budget.monthlyCapDisplay} />
          </p>
        ) : null}
        <EventPools runtime={runtime} project={project} />
        <Participation project={project} successorName={successor} install={<Install runtime={runtime} project={project} reads={reads} networkPays={networkPays} nowMs={nowMs} />} />
      </section>
      {feedRequested(project.id) ? <Feed runtime={runtime} project={project} reads={reads} /> : null}
      {active ? <SuggestedWork section={section} project={project} boot={boot} reads={reads} repositoryRegistry={repositoryRegistry} /> : null}
      <History runtime={runtime} project={project} reads={reads} networkPays={networkPays} nowMs={nowMs} />
      <Contributors runtime={runtime} project={project} reads={reads} networkPays={networkPays} nowMs={nowMs} />
    </main>
  );
}

export function ProjectPage({ runtime, route, networkPays, repositoryRegistry }: ProjectPageProps) {
  const section = projectRuntime(runtime);
  const registry = useOnce(section, "registry", () => loadRegistry());
  const reads = useOnce(section, "reads", () => projectReads());
  if (registry.status === "running") return <Loading />;
  if (registry.status === "failed") return <ProjectsUnavailable message={registry.message} onRetry={() => retryOnce(section, "registry")} />;
  if (registry.value.error !== undefined) return <ProjectsUnavailable message={registry.value.error} onRetry={() => retryOnce(section, "registry")} />;
  const record = findProject(registry.value, route.projectId);
  if (record === undefined) return <ProjectNotFound segment={route.projectId} />;
  const project = projectOf(record);
  if (project === undefined) return <ProjectsUnavailable message={projectMessages.unreadable} onRetry={() => retryOnce(section, "registry")} />;
  if (reads.status === "running") return <Loading />;
  if (reads.status === "failed") return <ProjectsUnavailable message={reads.message} onRetry={() => retryOnce(section, "reads")} />;
  const found: Found = { runtime, project, boot: registry.value, reads: reads.value, networkPays, repositoryRegistry };
  if (hasBountyOverview(project)) return <BountyOverview key={project.id} {...found} />;
  return <ProjectOverview key={project.id} section={section} {...found} />;
}
