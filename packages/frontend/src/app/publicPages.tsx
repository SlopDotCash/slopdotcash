// spec/frontend/registry.md, "A page that acts on a project manifest needs a current registry and other pages show the last good registry labelled stale"; spec/frontend/presentation.md, "Home shows the top ten public contributors only while the standings were collected within the last 36 hours"; spec/frontend/projections.md, "Pool funding is Funded, Withdrawn or points only"; spec/frontend/projections.md, "Listings tag a positive current amount as Vaulted, Promised or Configured, and say when it is not vaulted"; spec/frontend/poolListing.md, "Home shows the listed Featured and Community projects once the funding read settles, Featured as cards and Community ten to a page"; spec/backend/intakeCap.md, "The lists leave a paused project out, its page says why, and a failed read lists it as before"; spec/frontend/projections.md, "Free funds show how many whole months of the current amount they cover"; spec/frontend/views.md, "A published maintainer share shows this month's share, and next month's while a change waits"; spec/frontend/projections.md, "The merge line stays hidden until a repository is read, and a failed read shows its date"; spec/frontend/views.md, "Who-builds counts come only from the committed 2026-09-17 snapshot pinned by its digest"; spec/frontend/requests.md, "Empty and denied never display retained rows as current data"; spec/backend/backlogRule.md, "The lists leave an out-of-rotation project out and its page says why"; spec/frontend/recordPages.md, "The record lists the open pools Funded this month first, then every other registered project"
import { Effect, Stream } from "effect";
import type { PoolRead } from "../../gen/frontend__projections.ts";
import type { ReadStatus } from "../../gen/frontend__requests.ts";
import { networkPays } from "../kernels/payingNetworks.ts";
import { maintainerShareLines } from "../projections/maintainerShare.ts";
import { mergeActivityCardLine, summarizeModelOutcomes, summarizeMonthlyOutcomeRates, summarizeWhoBuilds } from "../projections/statistics.ts";
import { type PoolFundingIndex, whoBuildsFigures } from "../reads/funding.vibe";
import { listedProjects, loadRegistry, type RegistryBoot } from "../reads/registry.vibe";
import { repositoryRegistryOf } from "../reads/registryTerms.ts";
import { useView, type Watch } from "../screens/account/useView.ts";
import { HomePage, projectCoverage } from "../screens/home/index.ts";
import { type ContributorReads, contributorReads, contributorRuntime } from "../screens/points/reads.vibe";
import type { StandingsSummary } from "../reads/points.vibe";
import type { ListedProject, MergeLine, Shown } from "../screens/home/index.ts";
import { poolReadOf } from "../screens/projects/history.ts";
import { type MergeIndex, projectFunding, projectHeld, projectOutOfRotation, projectPromiseOf } from "../screens/projects/summary.ts";
import { projectOf } from "../screens/projects/project.schema.ts";
import { loadRead, loadWork, type ProjectReads, type ProjectRuntime, projectReads, projectRuntime, type ShownRead } from "../screens/projects/reads.vibe";
import { type LiveFootprint, SponsorsPage } from "../screens/public/index.ts";
import { RecordPage } from "../screens/public/RecordPage.tsx";
import { retryOnce, type Settled, useMounted, useNow, useOnce } from "./hooks.ts";
import type { PageProps } from "./pages.ts";
import type { PageRuntime } from "./runtime.vibe";

type WhoBuilds = Effect.Success<ReturnType<typeof whoBuildsFigures>>;

interface Listing {
  readonly projects: Shown<ReadonlyArray<ListedProject>>;
  readonly funding: PoolRead;
}

interface ListingReads {
  readonly pool: Shown<PoolFundingIndex>;
  readonly merge: Shown<MergeIndex>;
}

const unread: Shown<never> = { status: "Loading", value: undefined };

function shownOf<T>(target: ShownRead<T>, status: ReadStatus): Shown<T> {
  return {
    status: status === "Idle" ? "Loading" : status,
    value: target.read.value(),
    onRetry: () => void target.runtime.runPromise(target.read.load()),
  };
}

const watchListingReads: Watch<ListingReads, ProjectReads> = (show) =>
  Effect.gen(function* () {
    const reads = yield* projectReads();
    const [initialPool, initialMerge] = yield* Effect.all([reads.pool.read.machine.get(), reads.merge.read.machine.get()]);
    let poolStatus: ReadStatus = initialPool.status;
    let mergeStatus: ReadStatus = initialMerge.status;
    const publish = () => show({ pool: shownOf(reads.pool, poolStatus), merge: shownOf(reads.merge, mergeStatus) });
    yield* publish();
    yield* Effect.all(
      [
        Stream.runForEach(reads.pool.read.machine.changes, (state) =>
          Effect.sync(() => {
            poolStatus = state.status;
          }).pipe(Effect.andThen(publish)),
        ),
        Stream.runForEach(reads.merge.read.machine.changes, (state) =>
          Effect.sync(() => {
            mergeStatus = state.status;
          }).pipe(Effect.andThen(publish)),
        ),
        loadRead(reads.pool, "all"),
        loadRead(reads.merge, "all"),
      ],
      { concurrency: "unbounded" },
    );
  }).pipe(Effect.asVoid);

const watchStandings: Watch<Shown<StandingsSummary>, ContributorReads> = (show) =>
  Effect.gen(function* () {
    const reads = yield* contributorReads();
    const publish = (status: ReadStatus) => show(shownOf(reads.summary, status));
    const current = yield* reads.summary.read.machine.get();
    yield* publish(current.status);
    yield* Effect.all([Stream.runForEach(reads.summary.read.machine.changes, (state) => publish(state.status)), loadRead(reads.summary, "all")], { concurrency: "unbounded" });
  }).pipe(Effect.asVoid);

function settledStatus(settled: Settled<unknown>): ReadStatus {
  return settled.status === "running" ? "Loading" : settled.status === "failed" ? "Failed" : "Current";
}

function registryStatus(boot: RegistryBoot): ReadStatus {
  return boot.error !== undefined ? "Failed" : boot.freshness.tag === "RegistryStale" ? "Stale" : "Current";
}

function listingOf(boot: RegistryBoot, pool: Shown<PoolFundingIndex>, merge: Shown<MergeIndex>, nowMs: number): Listing {
  const now = new Date(nowMs);
  const shown = listedProjects(boot).flatMap((record) => {
    const project = projectOf(record);
    return project === undefined ? [] : [{ record, project }];
  });
  const listed = shown.map(({ record, project }) => {
    const read = { status: pool.status, vaults: pool.value?.get(project.id) };
    const funding = projectFunding({ project, read, networkPays, nowMs });
    const promise = projectPromiseOf({ project, funding, read, networkPays });
    const coverage = projectCoverage({ pool: funding.facts, deployments: project.deployments, vaults: read.vaults ?? [], networkPays });
    const shareLine = maintainerShareLines(record, now)?.card;
    return {
      ...project,
      funding: funding.facts,
      promise,
      coverage,
      held: projectHeld(project, merge, nowMs),
      outOfRotation: projectOutOfRotation(project, merge, nowMs),
      ...(shareLine === undefined ? {} : { shareLine }),
      escrow: { deployments: project.deployments },
    } satisfies ListedProject;
  });
  return {
    projects: { status: registryStatus(boot), value: boot.error === undefined ? listed : undefined },
    funding: poolReadOf(pool.status),
  };
}

function mergeLineOf(merge: Shown<MergeIndex>, nowMs: number): MergeLine {
  return (project) => (merge.status === "Current" || merge.status === "Stale" ? mergeActivityCardLine(merge.value?.get(project.id), nowMs) : null);
}

function retryRegistry(section: ProjectRuntime): Shown<never> {
  return {
    status: "Failed",
    value: undefined,
    onRetry: () => {
      retryOnce(section, "registry");
    },
  };
}

function useListing(runtime: PageRuntime): Listing {
  const section = projectRuntime(runtime);
  const boot = useOnce(section, "registry", () => loadRegistry());
  const live = useView(section, watchListingReads);
  const nowMs = useNow();
  if (boot.status === "done") return listingOf(boot.value, live?.pool ?? unread, live?.merge ?? unread, nowMs);
  return { projects: boot.status === "failed" ? retryRegistry(section) : unread, funding: "PoolLoading" };
}

export function HomeRoute({ runtime }: PageProps) {
  const { projects, funding } = useListing(runtime);
  const summary = useView(contributorRuntime(runtime), watchStandings) ?? unread;
  const nowMs = useNow();
  return <HomePage runtime={runtime} projects={projects} funding={funding} standings={{ summary, nowMs }} />;
}

export function RecordRoute({ runtime }: { runtime: PageRuntime }) {
  const { projects, funding } = useListing(runtime);
  return <RecordPage runtime={runtime} current={projects.value ?? []} funding={projects.status === "Failed" ? "PoolFailed" : funding} />;
}

function liveOf(work: Settled<Effect.Success<ReturnType<typeof loadWork>>>): Shown<LiveFootprint> {
  if (work.status !== "done") return { status: settledStatus(work), value: undefined };
  const { snapshot } = work.value.board;
  const footprint = summarizeWhoBuilds(snapshot, () => undefined);
  const outcomes = summarizeModelOutcomes(snapshot);
  const months = summarizeMonthlyOutcomeRates(snapshot);
  return {
    status: work.value.stale ? "Stale" : "Current",
    value: {
      generatedAt: snapshot.generatedAt,
      contributors: footprint.contributors,
      windowDays: footprint.windowDays,
      scoredEvents: footprint.scoredEvents,
      mergedPullRequests: outcomes.totals.mergedPullRequests,
      mergedPullRequestsWithModel: outcomes.totals.mergedPullRequestsWithModel,
      minimumSample: outcomes.minimumSample,
      months,
    },
  };
}

const noMergeLine: MergeLine = () => null;

function SponsorsLoaded({ runtime, section, boot, pool, merge, whoBuilds }: { runtime: PageRuntime; section: ProjectRuntime; boot: RegistryBoot; pool: Shown<PoolFundingIndex>; merge: Shown<MergeIndex>; whoBuilds: WhoBuilds | undefined }) {
  const nowMs = useNow();
  const { projects } = listingOf(boot, pool, merge, nowMs);
  const mergeLine = mergeLineOf(merge, nowMs);
  const work = useMounted(section, () => loadWork(boot, repositoryRegistryOf, false));
  return <SponsorsPage runtime={runtime} projects={projects} mergeLine={mergeLine} networkPays={networkPays} whoBuilds={whoBuilds} live={liveOf(work)} />;
}

export function SponsorsRoute({ runtime }: PageProps) {
  const section = projectRuntime(runtime);
  const boot = useOnce(section, "registry", () => loadRegistry());
  const live = useView(section, watchListingReads);
  const whoBuilds = useOnce(section, "who-builds", () => whoBuildsFigures());
  const snapshot = whoBuilds.status === "done" ? whoBuilds.value : undefined;
  if (boot.status === "done") return <SponsorsLoaded runtime={runtime} section={section} boot={boot.value} pool={live?.pool ?? unread} merge={live?.merge ?? unread} whoBuilds={snapshot} />;
  const projects = boot.status === "failed" ? retryRegistry(section) : unread;
  return <SponsorsPage runtime={runtime} projects={projects} mergeLine={noMergeLine} networkPays={networkPays} whoBuilds={snapshot} live={unread} />;
}
