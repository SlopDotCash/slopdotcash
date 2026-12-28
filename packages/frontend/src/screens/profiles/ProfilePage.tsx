// spec/frontend/views.md, "Story: Read a contributor's profile"; spec/frontend/views.md, "A profile login resolves through membership, current actors, directory and journal in that order, and any current source vetoes a stale login"; spec/frontend/rankedSnapshot.md, "A candidate check records score and payment results separately"; spec/frontend/requests.md, "Only the current request may publish its validated result"; spec/points/penalties.md, "Standing is the month's accepted-work credits minus active debits, never below zero, whatever the order"; spec/backend/recruitingOptIn.md, "Story: Request an employer introduction strictly via Slop Inbox"
import { maxMessageLength, minMessageLength, type PublicMember } from "@repo/backend/client";
import { journalPenaltyAppliedThirds, type LeaderboardSnapshot } from "@repo/points/client";
import type { CycleIndex } from "@repo/settlement/client";
import { Alert, Button, cn, DataState, Disclosure, ExternalLink, Field, focusRing, Input, NotFound, Select, shell, Skeleton, Status, target, Textarea } from "@repo/ui";
import { profileCard, profileCardHeading, profileCardTitle } from "./ProfileActivity.tsx";
import { Clock, Info, Mail, Wallet as WalletIcon } from "lucide-react";
import { Cause, Effect, Exit, type Fiber, type ManagedRuntime, Stream } from "effect";
import { type FormEvent, useMemo, useState, useSyncExternalStore } from "react";
import type { ReadStatus } from "../../../gen/frontend__requests.ts";
import { NotFoundHead } from "../../app/notFoundHead.ts";
import type { PageProps } from "../../app/pages.ts";
import type { PageRuntime } from "../../app/runtime.vibe";
import { type ProfileActor, resolveProfileActor } from "../../projections/profile.ts";
import { findHistoricalProject, findProject, findProjectByRepositoryId, Registry, type RegistryBoot } from "../../reads/registry.vibe";
import type { Tier } from "../../platform/config.vibe";
import type { MemberLookup } from "../../reads/points.vibe";
import { readRecruitingProfile, requestRecruitingIntro } from "../account/recruitingApi.vibe";
import type { Watch } from "../account/useView.ts";
import type { Shown } from "../home/listing.ts";
import { useShownRead } from "../projects/hooks.ts";
import { formatMonth, projectAsset, projectName } from "../projects/index.ts";
import { loadRead, loadWork, type ProjectReads, type ProjectRuntime, projectReads, projectRuntime, type RepositoryRegistryOf, type ShownRead, type Work } from "../projects/reads.vibe";
import { messageOf, retryOnce, type Settled, useAction, useOnce } from "../../app/hooks.ts";
import { useBoundaryTime } from "../cycles/boundary.ts";
import { pointsText } from "../cycles/labels.ts";
import { useStandingHistory } from "../points/hooks.ts";
import { type ContributorReads, type ContributorRuntime, contributorReads, contributorRuntime, type Journal, origin, type Profiles, registryBoot } from "../points/reads.vibe";
import type { StandingHistory } from "../points/standings.ts";
import { ContributorIdentity } from "./ContributorIdentity.tsx";
import { ProfilePayments } from "./ProfilePayments.tsx";
import { type JoinStatus, ProfilePoints } from "./ProfilePoints.tsx";
import { currentActors, cycleShares, githubIdOf, type MembershipFacts, penaltyLabels, type ProjectTermsOf, shortAddress, type SnapshotStandings, snapshotStandings } from "./profile.ts";

export type ProfilePageProps = PageProps & {
  repositoryRegistry: RepositoryRegistryOf;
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

type ContributorStream = {
  census: Shown<Profiles>;
  me: Shown<PublicMember | null>;
  member: Shown<MemberLookup>;
  journal: Shown<Journal>;
};

const loadingRead: Shown<never> = { status: "Loading", value: undefined };

interface StreamSnapshot<A> {
  readonly value?: A;
  readonly cause?: Cause.Cause<unknown>;
}

interface StreamStore<A> {
  readonly get: () => StreamSnapshot<A>;
  readonly subscribe: (notify: () => void) => () => void;
}

function makeStreamStore<A, R>(runtime: ManagedRuntime.ManagedRuntime<R, unknown>, watch: Watch<A, R>): StreamStore<A> {
  let seen: StreamSnapshot<A> = {};
  let stop: (() => void) | undefined;
  const listeners = new Set<() => void>();
  const publish = (next: StreamSnapshot<A>) => {
    seen = next;
    for (const listener of listeners) listener();
  };
  return {
    get: () => seen,
    subscribe: (notify) => {
      listeners.add(notify);
      if (!stop) {
        const fiber = runtime.runFork(watch((value) => Effect.sync(() => publish({ value }))));
        fiber.addObserver((exit) => {
          if (Exit.isFailure(exit) && !Cause.hasInterruptsOnly(exit.cause)) publish({ ...seen, cause: exit.cause });
        });
        stop = () => fiber.interruptUnsafe();
      }
      return () => {
        listeners.delete(notify);
        if (listeners.size === 0) {
          stop?.();
          stop = undefined;
        }
      };
    },
  };
}

function useStream<A, R>(runtime: ManagedRuntime.ManagedRuntime<R, unknown>, watch: Watch<A, R>): A | undefined {
  const [store] = useState(() => makeStreamStore(runtime, watch));
  const { value, cause } = useSyncExternalStore(store.subscribe, store.get, store.get);
  if (cause) throw Cause.squash(cause);
  return value;
}

function shownOf<T>(source: ShownRead<T>, status: ReadStatus): Shown<T> {
  return {
    status: status === "Idle" ? "Loading" : status,
    value: source.read.value(),
    onRetry: () => void source.runtime.runPromise(source.read.load()),
  };
}

const watchCycles: Watch<Shown<CycleIndex>, ProjectReads> = (show) =>
  Effect.gen(function* () {
    const sectionReads = yield* projectReads();
    const publish = (status: ReadStatus) => show(shownOf(sectionReads.cycles, status));
    const current = yield* sectionReads.cycles.read.machine.get();
    yield* publish(current.status);
    yield* Effect.all(
      [
        Stream.runForEach(sectionReads.cycles.read.machine.changes, (state) => publish(state.status)),
        loadRead(sectionReads.cycles, "index"),
      ],
      { concurrency: "unbounded" },
    );
  }).pipe(Effect.asVoid);

function watchContributor(wanted: string): Watch<ContributorStream, ContributorReads> {
  return (show) =>
    Effect.gen(function* () {
      const reads = yield* contributorReads();
      yield* reads.member.read.select(wanted);
      const [c0, me0, mem0, j0] = yield* Effect.all([
        reads.profiles.read.machine.get(),
        reads.me.read.machine.get(),
        reads.member.read.machine.get(),
        reads.journal.read.machine.get(),
      ]);
      let censusStatus: ReadStatus = c0.status;
      let meStatus: ReadStatus = me0.status;
      let memberStatus: ReadStatus = mem0.status;
      let journalStatus: ReadStatus = j0.status;
      const publish = () =>
        show({
          census: shownOf(reads.profiles, censusStatus),
          me: shownOf(reads.me, meStatus),
          member: shownOf(reads.member, memberStatus),
          journal: shownOf(reads.journal, journalStatus),
        });
      yield* publish();
      yield* Effect.all(
        [
          Stream.runForEach(reads.profiles.read.machine.changes, (state) =>
            Effect.sync(() => {
              censusStatus = state.status;
            }).pipe(Effect.andThen(publish)),
          ),
          Stream.runForEach(reads.me.read.machine.changes, (state) =>
            Effect.sync(() => {
              meStatus = state.status;
            }).pipe(Effect.andThen(publish)),
          ),
          Stream.runForEach(reads.member.read.machine.changes, (state) =>
            Effect.sync(() => {
              memberStatus = state.status;
            }).pipe(Effect.andThen(publish)),
          ),
          Stream.runForEach(reads.journal.read.machine.changes, (state) =>
            Effect.sync(() => {
              journalStatus = state.status;
            }).pipe(Effect.andThen(publish)),
          ),
          loadRead(reads.profiles, "all"),
          loadRead(reads.me, "me"),
          loadRead(reads.member, wanted),
          loadRead(reads.journal, "all"),
        ],
        { concurrency: "unbounded" },
      );
    }).pipe(Effect.asVoid);
}

function loadWorkAfterRegistry(repositoryRegistry: RepositoryRegistryOf, force: boolean) {
  return Effect.gen(function* () {
    const reg = yield* Registry;
    const found = yield* reg.changes.pipe(
      Stream.filter((value): value is RegistryBoot => value !== undefined && value.error === undefined),
      Stream.runHead,
    );
    if (found._tag === "None") return yield* Effect.never;
    return yield* loadWork(found.value, repositoryRegistry, force);
  });
}

interface WorkStore {
  readonly get: () => Settled<Work>;
  readonly subscribe: (notify: () => void) => () => void;
  readonly retry: () => void;
}

function makeWorkStore(runtime: ProjectRuntime, repositoryRegistry: RepositoryRegistryOf): WorkStore {
  let shown: Settled<Work> = { status: "running" };
  let started = false;
  let active: Fiber.Fiber<Work, unknown> | undefined;
  const listeners = new Set<() => void>();
  const notifyAll = () => {
    for (const listener of listeners) listener();
  };
  const start = (force: boolean) => {
    started = true;
    const fiber = runtime.runFork(loadWorkAfterRegistry(repositoryRegistry, force));
    active = fiber;
    fiber.addObserver((exit) => {
      if (active !== fiber) return;
      active = undefined;
      if (Exit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause)) return;
      shown = Exit.isSuccess(exit) ? { status: "done", value: exit.value } : { status: "failed", message: messageOf(exit.cause) };
      notifyAll();
    });
  };
  return {
    get: () => shown,
    subscribe: (notify) => {
      listeners.add(notify);
      if (!started) start(false);
      return () => {
        listeners.delete(notify);
        if (listeners.size === 0 && active !== undefined) {
          const fiber = active;
          active = undefined;
          started = false;
          fiber.interruptUnsafe();
        }
      };
    },
    retry: () => {
      if (active !== undefined) {
        const fiber = active;
        active = undefined;
        fiber.interruptUnsafe();
      }
      shown = { status: "running" };
      started = false;
      notifyAll();
      if (listeners.size > 0) start(true);
    },
  };
}

function useProfileWork(runtime: ProjectRuntime, repositoryRegistry: RepositoryRegistryOf): { readonly work: Settled<Work>; readonly retry: () => void } {
  const [store] = useState(() => makeWorkStore(runtime, repositoryRegistry));
  const work = useSyncExternalStore(store.subscribe, store.get, store.get);
  return { work, retry: store.retry };
}

type Board = {
  runtime: PageRuntime;
  signedIn: boolean;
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
  return <ProfilePayments cycles={cycles ? shares : undefined} githubId={githubId} direct={direct} vault={vault} nameOf={(id) => projectName(board.boot, id)} assetOf={(id) => projectAsset(board.boot, id)} nowMs={board.nowMs} tier={board.tier} />;
}

export function Projects({ boot, standings, actor }: Pick<Board, "boot" | "standings"> & { actor: ProfileActor }) {
  const views = (standings?.views ?? []).filter((view) => view.leaders.some((leader) => leader.actor.id === actor.id));
  const first = views[0];
  if (first === undefined) return null;
  const named = views.map((view) => {
    const id = view.project.id;
    const record = findHistoricalProject(boot, id);
    const listed = findProject(boot, id);
    return { id, name: typeof record?.name === "string" ? record.name : id, href: listed === undefined ? `/cycles?project=${encodeURIComponent(id)}` : `/projects/${typeof listed.slug === "string" ? listed.slug : id}` };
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
              <a href={project.href} className="rounded-sm font-bold text-foreground underline underline-offset-4 hover:decoration-2">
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

/** @throws {never} */
export function introductionReady(company: string, roleTitle: string, message: string): boolean {
  const companyLength = [...company.trim()].length;
  const roleLength = [...roleTitle.trim()].length;
  const messageLength = [...message.trim()].length;
  return companyLength >= 2 && companyLength <= 100 && roleLength >= 2 && roleLength <= 100 && messageLength >= minMessageLength && messageLength <= maxMessageLength;
}

function RecruitingCard({ runtime, login, signedIn, isOwn }: { runtime: PageRuntime; login: string; signedIn: boolean; isOwn: boolean }) {
  const read = useOnce(runtime, `recruiting-profile:${login.toLowerCase()}`, () => readRecruitingProfile(login));
  const [company, setCompany] = useState("");
  const [roleTitle, setRoleTitle] = useState("");
  const [projectId, setProjectId] = useState("");
  const [message, setMessage] = useState("");
  const { busy, error, notice, setNotice, act } = useAction(runtime);

  if (read.status !== "done" || !read.value.optedIn) return null;
  const status = read.value;

  const ready = introductionReady(company, roleTitle, message);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!ready) return;
    act(requestRecruitingIntro({ targetLogin: status.login, company, roleTitle, message, ...(projectId === "" ? {} : { projectId }) }), () => {
      setCompany("");
      setRoleTitle("");
      setProjectId("");
      setMessage("");
      setNotice(`Introduction sent to @${status.login}'s Slop Inbox.`);
    });
  };

  return (
    <section aria-label="Recruiting" className={profileCard}>
      <div className={profileCardHeading}>
        <h2 className={profileCardTitle}>Recruiting</h2>
        <span>Open to introductions via Slop Inbox</span>
      </div>
      <div className="mt-4 flex flex-col gap-3">
        {status.languages.length > 0 ? <p className="text-sm text-foreground">Languages: {status.languages.join(", ")}</p> : null}
        {status.projects.length > 0 ? (
          <p className="text-sm text-foreground">
            Projects:{" "}
            {status.projects.map((project, index) => (
              <span key={project}>
                {index > 0 ? ", " : null}
                <a href={`/projects/${encodeURIComponent(project)}`} className={linkClass}>
                  {project}
                </a>
              </span>
            ))}
          </p>
        ) : null}
        {status.note !== "" ? <p className="text-sm text-muted-foreground">{status.note}</p> : null}
        {isOwn ? (
          <a href="/account#recruiting" className={linkClass}>
            Manage recruiting opt-in
          </a>
        ) : signedIn ? (
          <Disclosure summary="Request introduction via Slop Inbox">
            <form className="flex flex-col gap-3 pt-2" onSubmit={submit}>
              <Field label="Company">
                <Input value={company} maxLength={100} placeholder="Acme" onChange={(event) => setCompany(event.target.value)} />
              </Field>
              <Field label="Role">
                <Input value={roleTitle} maxLength={100} placeholder="Staff Engineer" onChange={(event) => setRoleTitle(event.target.value)} />
              </Field>
              {status.projects.length > 0 ? (
                <Field label="Project (optional)">
                  <Select value={projectId} onChange={(event) => setProjectId(event.target.value)}>
                    <option value="">Any project</option>
                    {status.projects.map((project) => (
                      <option key={project} value={project}>{project}</option>
                    ))}
                  </Select>
                </Field>
              ) : null}
              <Field label="Message">
                <Textarea value={message} maxLength={maxMessageLength} rows={3} placeholder="Introduce your team and role. Delivered strictly to their Slop Inbox." onChange={(event) => setMessage(event.target.value)} />
              </Field>
              <p className="text-sm text-muted-foreground">Company and role need 2 to 100 characters; the message needs {minMessageLength} to {maxMessageLength} characters.</p>
              {notice ? <p role="status" className="text-sm text-foreground">{notice}</p> : null}
              {error ? <Alert variant="destructive">{error}</Alert> : null}
              <Button type="submit" size="sm" className="self-start" loading={busy} disabled={!ready}>
                <Mail aria-hidden className="size-4" />
                Send via Slop Inbox
              </Button>
            </form>
          </Disclosure>
        ) : (
          <a href={`/login?next=${encodeURIComponent(`/contributors/${status.login}`)}`} className={linkClass}>
            Sign in to request an introduction via Slop Inbox
          </a>
        )}
      </div>
    </section>
  );
}

function Recorded({ board, actor, history, applied, census, own, joined, joinStatus }: { board: Board; actor: ProfileActor; history: Shown<StandingHistory>; applied: ReadonlyMap<string, number> | undefined } & Pick<Parameters<typeof ProfilePoints>[0], "census" | "own" | "joined" | "joinStatus">) {
  const { runtime, signedIn, login, boot, snapshot, standings, cycles, reads, product, tier, nowMs } = board;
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
  const recruiting = <RecruitingCard runtime={runtime} login={actor.login} signedIn={signedIn} isOwn={own !== undefined} />;
  if (!matched && shares.length === 0 && global === undefined) {
    return (
      <main className={pageClass}>
        <div data-ui-reveal="" className="flex flex-col gap-8">
          <ProfilePoints key={login.toLowerCase()} {...shared} showIdentity notFoundWhenUnrecorded />
          {recruiting}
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
        {recruiting}
        <Penalties boot={boot} snapshot={snapshot} applied={applied} actor={actor} />
      </div>
    </main>
  );
}

function Sections({ props, section, contributor }: { props: ProfilePageProps; section: ProjectRuntime; contributor: ContributorRuntime }) {
  const { route, repositoryRegistry, projectTerms } = props;
  const login = route.login;
  const wanted = login.toLowerCase();
  const registry = useOnce(section, "registry", () => registryBoot());
  const sectionReads = useOnce(section, "reads", () => projectReads());
  const reads = useOnce(contributor, "reads", () => contributorReads());
  const site = useOnce(contributor, "origin", () => origin());
  const cycles = useStream(section, watchCycles) ?? loadingRead;
  const [contributorWatch] = useState(() => watchContributor(wanted));
  const contributorData = useStream(contributor, contributorWatch);
  const census = contributorData?.census ?? loadingRead;
  const me = contributorData?.me ?? loadingRead;
  const member = contributorData?.member ?? loadingRead;
  const journal = contributorData?.journal ?? loadingRead;
  const history = useStandingHistory(journal);
  const { work, retry: retryWork } = useProfileWork(section, repositoryRegistry);
  const bootLoading = sectionReads.status === "running" || reads.status === "running" || site.status === "running" || registry.status === "running";
  const bootFailed =
    sectionReads.status === "failed" ||
    reads.status === "failed" ||
    site.status === "failed" ||
    registry.status === "failed" ||
    (registry.status === "done" && registry.value.error !== undefined);
  const boot = registry.status === "done" && registry.value.error === undefined ? registry.value : undefined;
  const snapshot = !bootLoading && !bootFailed && work.status === "done" ? work.value.board.snapshot : undefined;
  const payment = !bootLoading && !bootFailed && work.status === "done" ? work.value.board.payment : undefined;
  const standings = useMemo(
    () => (snapshot === undefined || boot === undefined ? undefined : snapshotStandings(snapshot, payment, repositoryRegistry(boot), projectTerms(boot), cycles.value?.cycles ?? [])),
    [snapshot, payment, repositoryRegistry, projectTerms, boot, cycles.value],
  );
  const nowMs = useBoundaryTime(section, (cycles.value?.cycles ?? []).map((cycle) => (cycle.state === "review" && cycle.reviewEndsAt ? Date.parse(cycle.reviewEndsAt) : undefined)));
  const own = me.value && me.value.actor.login.toLowerCase() === wanted ? facts(me.value) : undefined;
  const joined = member.value?.kind === "member" ? facts(member.value.member) : undefined;
  const joinStatus = joinStatusOf(member);
  const meLoading = pending.has(me.status);
  const deciding = snapshot === undefined || census.value === undefined || meLoading || (!own && joinStatus === "loading");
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
  const retryBoot = () => {
    retryOnce(section, "registry");
    retryOnce(section, "reads");
    retryOnce(contributor, "reads");
    retryOnce(contributor, "origin");
    retryWork();
  };
  if (bootFailed) return <Unverified login={login} status="Failed" onRetry={retryBoot} />;
  if (!bootLoading && work.status === "failed") return <Unverified login={login} status="Failed" onRetry={retryWork} />;
  if (snapshot !== undefined && actor !== undefined && boot !== undefined && sectionReads.status === "done" && reads.status === "done" && site.status === "done") {
    const board: Board = { runtime: props.runtime, signedIn: me.value !== null && me.value !== undefined, login, boot, snapshot, standings, cycles, section: sectionReads.value, reads: reads.value, product: site.value.product, tier: site.value.tier, nowMs };
    return (
      <>
        {standings === undefined ? <DataState status="Invalid" onRetry={retryWork} className={cn(shell, "mb-1 pt-9")} /> : null}
        <Recorded board={board} actor={actor} history={history} applied={applied} census={census} own={own} joined={joined} joinStatus={joinStatus} />
      </>
    );
  }
  const checking = pending.has(census.status) || joinStatus === "loading" || meLoading || pending.has(history.status);
  if (snapshot === undefined || checking) return <Unverified login={login} status="Loading" />;
  const unavailable = failed.has(census.status) || joinStatus === "unavailable" || failed.has(me.status) || failed.has(history.status);
  if (!unavailable) return <UnknownContributor login={login} />;
  const retryProfile = () => {
    census.onRetry?.();
    member.onRetry?.();
    me.onRetry?.();
    journal.onRetry?.();
  };
  return (
    <main className={pageClass}>
      <ContributorIdentity actor={{ login }} />
      <p role="status">Profile unavailable</p>
      <Button variant="outline" size="sm" className="self-start" aria-label="Retry profile" onClick={retryProfile}>
        Retry
      </Button>
    </main>
  );
}

export function ProfilePage(props: ProfilePageProps) {
  return <Sections key={props.route.login.toLowerCase()} props={props} section={projectRuntime(props.runtime)} contributor={contributorRuntime(props.runtime)} />;
}
