// spec/frontend/views.md, "Story: Read a contributor's profile"; spec/frontend/views.md, "A profile login resolves through membership, current actors, directory and journal in that order, and any current source vetoes a stale login"; spec/frontend/rankedSnapshot.md, "A candidate check records score and payment results separately"; spec/frontend/requests.md, "Only the current request may publish its validated result"; spec/points/penalties.md, "Standing is the month's accepted-work credits minus active debits, never below zero, whatever the order"
import type { PublicMember } from "@repo/backend/client";
import { journalPenaltyAppliedThirds, type LeaderboardSnapshot } from "@repo/points/client";
import type { CycleIndex } from "@repo/settlement/client";
import { Button, cn, DataState, Disclosure, ExternalLink, focusRing, NotFound, shell, Skeleton, Status, target } from "@repo/ui";
import { profileCard, profileCardHeading, profileCardTitle } from "./ProfileActivity.tsx";
import { Clock, Info, Wallet as WalletIcon } from "lucide-react";
import type { Effect } from "effect";
import { useMemo, useState } from "react";
import type { ReadStatus } from "../../../gen/frontend__requests.ts";
import { NotFoundHead } from "../../app/notFoundHead.ts";
import type { PageProps } from "../../app/pages.ts";
import { type ProfileActor, resolveProfileActor } from "../../projections/profile.ts";
import { findHistoricalProject, findProjectByRepositoryId, type RegistryBoot } from "../../reads/registry.vibe";
import type { Tier } from "../../platform/config.vibe";
import type { MemberLookup } from "../../reads/points.vibe";
import type { Shown } from "../home/listing.ts";
import { useShownRead } from "../projects/hooks.ts";
import { formatMonth, projectName } from "../projects/index.ts";
import { loadWork, type ProjectRuntime, projectReads, projectRuntime, type RepositoryRegistryOf, type Work } from "../projects/reads.vibe";
import { retryOnce, type Settled, useMounted, useOnce } from "../../app/hooks.ts";
import { useBoundaryTime } from "../cycles/boundary.ts";
import { pointsText } from "../cycles/labels.ts";
import { useStandingHistory } from "../points/hooks.ts";
import { type ContributorRuntime, contributorReads, contributorRuntime, type Journal, origin, type Profiles, registryBoot } from "../points/reads.vibe";
import type { StandingHistory } from "../points/standings.ts";
import { ContributorIdentity } from "./ContributorIdentity.tsx";
import { ProfilePayments } from "./ProfilePayments.tsx";
import { type JoinStatus, ProfilePoints } from "./ProfilePoints.tsx";
import { currentActors, cycleShares, githubIdOf, type MembershipFacts, penaltyLabels, type ProjectTermsOf, shortAddress, type SnapshotStandings, snapshotStandings } from "./profile.ts";

export type ProfilePageProps = PageProps & {
  /** The repository registry the public snapshot is checked against, from the project registry. */
  repositoryRegistry: RepositoryRegistryOf;
  /** Every registered project's reward terms, from the project registry. */
  projectTerms: ProjectTermsOf;
};

type ProjectSection = Effect.Success<ReturnType<typeof projectReads>>;
type ContributorSection = Effect.Success<ReturnType<typeof contributorReads>>;

const pageClass = cn(shell, "flex min-h-[70vh] flex-1 flex-col gap-8 pt-9 pb-18");
const linkClass = "text-primary underline underline-offset-4 hover:decoration-2";
const failed: ReadonlySet<ReadStatus> = new Set(["Failed", "Invalid", "Unavailable", "Denied", "Cancelled"]);
const pending: ReadonlySet<ReadStatus> = new Set(["Idle", "Loading"]);
const profileSkeleton = (
  <>
    <Skeleton shape="metrics" count={4} />
    <Skeleton shape="list" />
  </>
);

function Unverified({ login, status, onRetry }: { login: string; status: ReadStatus; onRetry?: () => void }) {
  return (
    <main className={pageClass}>
      <ContributorIdentity actor={{ login }} />
      <DataState status={status} onRetry={onRetry} skeleton={profileSkeleton} />
    </main>
  );
}

function UnknownContributor({ login }: { login: string }) {
  return (
    <NotFound title={`@${login} not found`} className={pageClass}>
      <NotFoundHead />
      <p>
        <a href="/points" className={linkClass}>
          Find a contributor
        </a>
      </p>
    </NotFound>
  );
}

/** @throws {never} */
function facts(member: Pick<PublicMember, "actor">): MembershipFacts {
  return { actor: member.actor };
}

/** @throws {never} */
function joinStatusOf(member: Shown<MemberLookup>): JoinStatus {
  if (pending.has(member.status)) return "loading";
  if (member.status === "Empty" || member.value?.kind === "absent") return "absent";
  return member.value?.kind === "member" ? "ready" : "unavailable";
}

type ProfileReads = {
  cycles: Shown<CycleIndex>;
  census: Shown<Profiles>;
  me: Shown<PublicMember | null>;
  member: Shown<MemberLookup>;
  journal: Shown<Journal>;
  history: Shown<StandingHistory>;
};

type Board = {
  login: string;
  boot: RegistryBoot;
  snapshot: LeaderboardSnapshot;
  standings: SnapshotStandings | undefined;
  cycles: Shown<CycleIndex>;
  section: ProjectSection;
  reads: ContributorSection;
  product: boolean;
  tier: Tier;
  nowMs: number;
};

function CurrentWallet({ reads, githubId, past }: Pick<Board, "reads"> & { githubId: string; past: WalletProof | undefined }) {
  const wallet = useShownRead(reads.wallet, githubId);
  const shown = (wallet.status === "Current" ? wallet.value : undefined) ?? past;
  return shown ? <WalletLink proof={shown} past={shown === past} /> : null;
}

function WalletLink({ proof, past }: { proof: WalletProof; past: boolean }) {
  const short = shortAddress(proof.address);
  return (
    <ExternalLink href={proof.sourceUrl} className="inline-flex min-h-6 items-center gap-1.5 rounded-sm font-mono hover:text-foreground" label={`${past ? "Past wallet" : "Wallet"} · ${short}`}>
      {past ? (
        <span title="Past wallet">
          <Clock aria-hidden className="size-3.5" />
        </span>
      ) : (
        <WalletIcon aria-hidden className="size-3.5" />
      )}
      {short}
    </ExternalLink>
  );
}

type WalletProof = { readonly address: string; readonly sourceUrl: string };

function Wallet({ reads, actor, shares }: Pick<Board, "reads"> & { actor: ProfileActor; shares: ReturnType<typeof cycleShares> }) {
  const githubId = githubIdOf(actor);
  const past = shares.find(({ contributor }) => contributor.wallet)?.contributor.wallet ?? undefined;
  if (githubId !== undefined) return <CurrentWallet reads={reads} githubId={githubId} past={past} />;
  return past ? <WalletLink proof={past} past /> : null;
}

const unread: Shown<never> = { status: "Idle", value: undefined };

function Payments({ board, githubId, shares, cycles }: { board: Board; githubId: string; shares: ReturnType<typeof cycleShares>; cycles: boolean }) {
  const scope = `actor:${githubId}`;
  const direct = useShownRead(board.section.direct, scope);
  const vault = useShownRead(board.reads.vault, scope);
  return <ProfilePayments cycles={cycles ? shares : undefined} githubId={githubId} direct={direct} vault={vault} nameOf={(id) => projectName(board.boot, id)} nowMs={board.nowMs} tier={board.tier} />;
}

function Projects({ boot, standings, actor }: Pick<Board, "boot" | "standings"> & { actor: ProfileActor }) {
  const views = (standings?.views ?? []).filter((view) => view.leaders.some((leader) => leader.actor.id === actor.id));
  const first = views[0];
  if (first === undefined) return null;
  const named = views.map((view) => {
    const record = findHistoricalProject(boot, view.project.id);
    return { id: view.project.id, name: projectName(boot, view.project.id) ?? view.project.id, slug: typeof record?.slug === "string" ? record.slug : view.project.id };
  });
  return (
    <section aria-label="Projects" className={profileCard}>
      <div className={profileCardHeading}>
        <h2 className={profileCardTitle}>Projects</h2>
        <span>{formatMonth(first.cycle.id)}</span>
      </div>
      <ul className="mt-6 grid gap-7.5">
        {named
          .sort((left, right) => left.name.localeCompare(right.name))
          .map((project) => (
            <li key={project.id}>
              <a href={`/projects/${project.slug}`} className="rounded-sm font-bold text-foreground underline underline-offset-4 hover:decoration-2">
                {project.name}
              </a>
            </li>
          ))}
      </ul>
    </section>
  );
}

function Penalties({ boot, snapshot, applied, actor }: Pick<Board, "boot" | "snapshot"> & { applied: ReadonlyMap<string, number> | undefined; actor: ProfileActor }) {
  const penalties = (snapshot.penalties ?? []).filter((penalty) => penalty.actor.id === actor.id);
  if (penalties.length === 0) return null;
  return (
    <Disclosure summary={`Penalty history · ${penalties.length}`}>
      <div className="flex flex-col gap-3">
        <a href="/how-it-works#penalties" className={cn(focusRing, linkClass, target, "inline-flex items-center justify-center self-start rounded-sm")} aria-label="How penalties work" title="How penalties work">
          <Info aria-hidden className="size-4" />
        </a>
        <ul className="flex flex-col gap-2">
          {penalties.map((penalty) => {
            const project = findProjectByRepositoryId(boot, penalty.repository);
            const appliedThirds = applied?.get(penalty.id);
            return (
              <li key={penalty.id}>
                <ExternalLink href={penalty.source.url} className={linkClass}>
                  {typeof project?.name === "string" ? project.name : penalty.repository} #{penalty.source.number}
                </ExternalLink>{" "}
                <Status presentation={{ tone: penalty.category === "spam" ? "Caution" : "Negative", icon: "Alert", label: penaltyLabels[penalty.category] ?? penalty.category }} />{" "}
                <span>
                  {formatMonth(penalty.occurredAt.slice(0, 7))} −{pointsText(penalty.debitThirds)} pts
                  {applied === undefined ? " · applied debit unavailable" : appliedThirds !== undefined ? ` · ${pointsText(appliedThirds)} applied` : null}
                </span>
              </li>
            );
          })}
        </ul>
      </div>
    </Disclosure>
  );
}

function Recorded({ board, actor, history, applied, census, own, joined, joinStatus }: { board: Board; actor: ProfileActor; history: Shown<StandingHistory>; applied: ReadonlyMap<string, number> | undefined } & Pick<Parameters<typeof ProfilePoints>[0], "census" | "own" | "joined" | "joinStatus">) {
  const { login, boot, snapshot, standings, cycles, reads, product, tier, nowMs } = board;
  const githubId = githubIdOf(actor);
  const x = useShownRead(reads.x, actor.id);
  const shares = cycleShares(cycles.value?.cycles ?? [], actor.id);
  const global = standings?.global.find((leader) => leader.actor.id === actor.id);
  const matched = (standings?.views ?? []).some((view) => view.leaders.some((leader) => leader.actor.id === actor.id));
  const payments =
    githubId === undefined ? (
      <ProfilePayments cycles={cycles.value === undefined ? undefined : shares} githubId={undefined} direct={unread} vault={unread} nameOf={(id) => projectName(boot, id)} nowMs={nowMs} tier={tier} />
    ) : (
      <Payments board={board} githubId={githubId} shares={shares} cycles={cycles.value !== undefined} />
    );
  const shared = { login, actorId: actor.id, census, history, own, joined, joinStatus, x: product ? x : undefined, payments };
  if (!matched && shares.length === 0 && global === undefined) {
    return (
      <main className={pageClass}>
        <div data-ui-reveal="">
          <ProfilePoints key={login.toLowerCase()} {...shared} showIdentity notFoundWhenUnrecorded />
        </div>
      </main>
    );
  }
  return (
    <main className={pageClass}>
      <ContributorIdentity actor={actor}>
        <Wallet reads={reads} actor={actor} shares={shares} />
      </ContributorIdentity>
      <div data-ui-reveal="" className="flex flex-col gap-8">
        <ProfilePoints key={login.toLowerCase()} {...shared}>
          <Projects boot={boot} standings={standings} actor={actor} />
        </ProfilePoints>
        <Penalties boot={boot} snapshot={snapshot} applied={applied} actor={actor} />
      </div>
    </main>
  );
}

function Resolve({ board, profileReads }: { board: Board; profileReads: ProfileReads }) {
  const { login, snapshot, standings } = board;
  const { census, me, member, journal, history } = profileReads;
  const wanted = login.toLowerCase();
  const own = me.value && me.value.actor.login.toLowerCase() === wanted ? facts(me.value) : undefined;
  const joined = member.value?.kind === "member" ? facts(member.value.member) : undefined;
  const joinStatus = joinStatusOf(member);
  const meLoading = pending.has(me.status);
  const deciding = census.value === undefined || meLoading || (!own && joinStatus === "loading");
  const actor = useMemo(
    () =>
      deciding
        ? undefined
        : resolveProfileActor({
            login,
            actors: currentActors(snapshot, standings?.views ?? [], me.value?.actor),
            people: census.value?.people ?? [],
            member: (own ?? joined)?.actor ?? null,
            journal: history.value === undefined ? null : history.value.members.map((entry) => entry.actor),
          }),
    [deciding, login, snapshot, standings, me.value, census.value, own, joined, history.value],
  );
  const applied = useMemo(
    () => standings?.appliedFor(journal.value !== undefined ? journalPenaltyAppliedThirds(journal.value) : undefined),
    [standings, journal.value],
  );
  if (actor) return <Recorded board={board} actor={actor} history={history} applied={applied} census={census} own={own} joined={joined} joinStatus={joinStatus} />;
  const checking = pending.has(census.status) || joinStatus === "loading" || meLoading || pending.has(history.status);
  const unavailable = failed.has(census.status) || joinStatus === "unavailable" || failed.has(me.status) || failed.has(history.status);
  if (!checking && !unavailable) return <UnknownContributor login={login} />;
  const retry = () => {
    census.onRetry?.();
    member.onRetry?.();
    me.onRetry?.();
    journal.onRetry?.();
  };
  return (
    <main className={pageClass}>
      <ContributorIdentity actor={{ login }} />
      {checking ? (
        <DataState status="Loading" skeleton={profileSkeleton} />
      ) : (
        <>
          <p role="status">Profile unavailable</p>
          <Button variant="outline" size="sm" className="self-start" aria-label="Retry profile" onClick={retry}>
            Retry
          </Button>
        </>
      )}
    </main>
  );
}

function boardStatus(read: Settled<Work>): ReadStatus {
  if (read.status === "running") return "Loading";
  if (read.status === "failed") return "Failed";
  return read.value.stale || read.value.refreshFailed ? "Stale" : "Current";
}

function Snapshot({ props, section, sectionReads, reads, boot, product, tier, force, onRetry, profileReads }: { props: ProfilePageProps; section: ProjectRuntime; sectionReads: ProjectSection; reads: ContributorSection; boot: RegistryBoot; product: boolean; tier: Tier; force: boolean; onRetry: () => void; profileReads: ProfileReads }) {
  const { route, repositoryRegistry, projectTerms } = props;
  const { cycles } = profileReads;
  const work = useMounted(section, () => loadWork(boot, repositoryRegistry, force));
  const snapshot = work.status === "done" ? work.value.board.snapshot : undefined;
  const payment = work.status === "done" ? work.value.board.payment : undefined;
  const standings = useMemo(
    () => (snapshot === undefined ? undefined : snapshotStandings(snapshot, payment, repositoryRegistry(boot), projectTerms(boot), cycles.value?.cycles ?? [])),
    [snapshot, payment, repositoryRegistry, projectTerms, boot, cycles.value],
  );
  const nowMs = useBoundaryTime(section, (cycles.value?.cycles ?? []).map((cycle) => (cycle.state === "review" && cycle.reviewEndsAt ? Date.parse(cycle.reviewEndsAt) : undefined)));
  if (snapshot === undefined) return <Unverified login={route.login} status={boardStatus(work)} onRetry={onRetry} />;
  const board: Board = { login: route.login, boot, snapshot, standings, cycles, section: sectionReads, reads, product, tier, nowMs };
  return (
    <>
      {standings === undefined ? <DataState status="Invalid" onRetry={onRetry} className={cn(shell, "mb-1 pt-9")} /> : null}
      <Resolve board={board} profileReads={profileReads} />
    </>
  );
}

function ProfileData({ props, section, sectionReads, reads, registry, product, tier, attempt, onRetrySnapshot, onRetryBoot }: { props: ProfilePageProps; section: ProjectRuntime; sectionReads: ProjectSection; reads: ContributorSection; registry: Settled<RegistryBoot>; product: boolean; tier: Tier; attempt: number; onRetrySnapshot: () => void; onRetryBoot: () => void }) {
  const login = props.route.login;
  const cycles = useShownRead(sectionReads.cycles, "index");
  const census = useShownRead(reads.profiles, "all");
  const me = useShownRead(reads.me, "me");
  const member = useShownRead(reads.member, login.toLowerCase());
  const journal = useShownRead(reads.journal, "all");
  const history = useStandingHistory(journal);
  if (registry.status === "running") return <Unverified login={login} status="Loading" />;
  if (registry.status === "failed" || registry.value.error !== undefined) return <Unverified login={login} status="Failed" onRetry={onRetryBoot} />;
  return (
    <Snapshot
      key={attempt}
      props={props}
      section={section}
      sectionReads={sectionReads}
      reads={reads}
      boot={registry.value}
      product={product}
      tier={tier}
      force={attempt > 0}
      onRetry={onRetrySnapshot}
      profileReads={{ cycles, census, me, member, journal, history }}
    />
  );
}

function Sections({ props, section, contributor }: { props: ProfilePageProps; section: ProjectRuntime; contributor: ContributorRuntime }) {
  const [attempt, setAttempt] = useState(0);
  const registry = useOnce(section, "registry", () => registryBoot());
  const sectionReads = useOnce(section, "reads", () => projectReads());
  const reads = useOnce(contributor, "reads", () => contributorReads());
  const site = useOnce(contributor, "origin", () => origin());
  const login = props.route.login;
  const retryBoot = () => {
    retryOnce(section, "registry");
    retryOnce(section, "reads");
    retryOnce(contributor, "reads");
    retryOnce(contributor, "origin");
  };
  if (sectionReads.status === "running" || reads.status === "running" || site.status === "running") return <Unverified login={login} status="Loading" />;
  if (sectionReads.status === "failed" || reads.status === "failed" || site.status === "failed") return <Unverified login={login} status="Failed" onRetry={retryBoot} />;
  return (
    <ProfileData
      props={props}
      section={section}
      sectionReads={sectionReads.value}
      reads={reads.value}
      registry={registry}
      product={site.value.product}
      tier={site.value.tier}
      attempt={attempt}
      onRetrySnapshot={() => setAttempt((count) => count + 1)}
      onRetryBoot={retryBoot}
    />
  );
}

/** `/contributors/:login`: the contributor once a current record confirms the login, their projects by name, pull requests, payments and penalties. */
export function ProfilePage(props: ProfilePageProps) {
  return <Sections key={props.route.login.toLowerCase()} props={props} section={projectRuntime(props.runtime)} contributor={contributorRuntime(props.runtime)} />;
}
