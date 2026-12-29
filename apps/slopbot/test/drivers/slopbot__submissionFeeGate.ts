// spec/slopbot/submissionFeeGate.md, "Story: Ask an outside contributor's deposit before the review, and close the pull request an hour after an unpaid ask"
import { Effect, Layer, ManagedRuntime, Redacted, Schema } from "effect";
import { FetchHttpClient } from "effect/http";
import type { D1Database, SqlValue } from "@repo/platform/bindings";
import { webCrypto } from "@repo/platform/crypto";
import { d1 } from "@repo/platform/d1";
import { github } from "@repo/platform/github";
import { database, migrate, startWorker } from "@repo/platform/testing";
import { settableClock } from "@repo/platform/testing/clock";
import { type GitHubFake, githubFake } from "@repo/platform/testing/github";
import { migrationsDir } from "@repo/platform/testing/paths";
import { type ProjectView, Registry, RegistryManifests, Restrictions, SubmissionFeeRates, SubmissionFeeSetting } from "@repo/ports/backend";
import { Enforcement } from "@repo/ports/security";
import type { StoredFeeSetting } from "../../gen/backend__submissionFeeSettings.ts";
import type { Driver, Options } from "../../gen/slopbot__submissionFeeGate.conformance.ts";
import type { Event, FeeFacts, FeeGate, GateState, PullFacts, Settlement } from "../../gen/slopbot__submissionFeeGate.ts";
import { dispatchFeeChecks } from "../../src/fee/dispatch.vibe";
import { gateSubmissionFee, storedSettingOf } from "../../src/fee/gate.vibe";
import { reopenKeptFee, reopenKeptOnMerge } from "../../src/fee/items.vibe";
import { refreshSubmissionFee } from "../../src/fee/refresh.vibe";
import { SubmissionFeeMode, feeNeededLabel, handBackLease, markAsked } from "../../src/fee/store.vibe";
import { addLabels } from "../../src/publish/labels.vibe";
import { webhookSettings } from "../../src/ingress/webhook.vibe";
import { type Job, JobQueue } from "../../src/jobs/job.vibe";

type Observed = Pick<FeeGate, "gate" | "labelNeeded" | "labelPaid"> & { readonly present: boolean; readonly paid: boolean; readonly settlement: Settlement };

interface Held {
  readonly fake: GitHubFake;
  readonly runtime: ManagedRuntime.ManagedRuntime<never, never>;
  readonly clock: ReturnType<typeof settableClock>;
  readonly db: D1Database;
  readonly number: number;
  readonly issue: number;
  readonly key: string;
  readonly gen: number;
  nodeSeq: number;
  appealSeq: number;
  now: number;
  mode: FeeFacts["mode"];
  manifest: string;
  since: string | null;
  contributor: boolean;
  hidden: boolean;
  failLabels: boolean;
  labelAttempted: boolean;
  unreadLink: boolean;
  report: Record<string, unknown>;
}

const start = 1793491200;
const keys = ["a", "b"];
const repo = "ada/widgets";
const repositoryId = 8301;
const installationId = 9501;
const projectId = "fee-project";
const wantedLabel = "slop-wanted";
const keepLabel = "slop-keep-fee";
const hour = 3_600_000;
const states: Readonly<Record<string, GateState>> = { recorded: "Recorded", asking: "Asking", asked: "Asked", paid: "Paid", released: "Released" };
const settlements: Readonly<Record<string, Settlement>> = { refund_due: "RefundDue", kept_due: "KeptDue", refunded: "Refunded", kept: "Kept" };
const finals: Readonly<Record<Settlement, string | null>> = { NoSettlement: null, RefundDue: null, KeptDue: null, Refunded: "refunded", Kept: "kept" };

const mf = startWorker({ d1: { FEE_A: "fee-gate-conformance-a", FEE_B: "fee-gate-conformance-b" } });
const databases = new Map<string, D1Database>();
for (const [key, binding] of [["a", "FEE_A"], ["b", "FEE_B"]] as const) {
  const failed = (await migrate(mf, binding, migrationsDir)).find((applied) => applied.error !== undefined);
  if (failed !== undefined) throw new Error(`migration ${failed.file} failed: ${failed.error}`);
  databases.set(key, await database(mf, binding));
}

const held = new Map<string, Held>();
let generation = 0;

function iso(seconds: number) {
  return new Date(seconds * 1000).toISOString();
}

function viewOf(state: Held): ProjectView {
  const status = state.contributor ? "Active" : "Paused";
  return {
    projectId, revision: 1, manifestSha256: "0".repeat(64), rowStatus: status, manifestStatus: status, listingTier: "Community",
    retirement: "NotRetired", stewardGithubId: "100", stewardAccount: "UserSteward", listing: { fromApplication: false },
    repositories: [{ id: String(repositoryId), nodeId: `R_${repositoryId}`, fullName: repo, integrationBranch: "main", aliases: [] }], closureConsent: false,
  };
}

function settingValue(setting: StoredFeeSetting): Record<string, unknown> | undefined {
  if (!setting.present) return undefined;
  const amount = !setting.amountGiven ? {} : { amountMinor: setting.amountWellFormed ? String(setting.amountMinor) : "not-a-number" };
  const asks = { AudienceUnset: {}, AskNew: { asks: "new" }, AskEveryone: { asks: "everyone" } }[setting.asks];
  return { enabled: setting.enabled, ...amount, ...(setting.flat ? { flat: true } : {}), ...asks, ...(setting.exactShape ? {} : { extra: true }) };
}

function handlerOf(state: () => Held, fake: GitHubFake) {
  return async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const request = new Request(input, init);
    const current = state();
    const path = new URL(request.url).pathname;
    if (current.failLabels && request.method === "POST" && path.endsWith("/labels")) {
      current.labelAttempted = true;
      return new Response("{\"message\":\"unavailable\"}", { status: 500 });
    }
    if (current.unreadLink && path.endsWith("/graphql")) return new Response("{\"errors\":[{\"message\":\"unavailable\"}]}", { status: 200, headers: { "content-type": "application/json" } });
    if (request.method !== "GET" || !path.endsWith(`/pulls/${current.number}`)) return fake.fetch(request);
    if (current.hidden) return new Response("{\"message\":\"Not Found\"}", { status: 404 });
    const answer = await fake.fetch(request);
    if (answer.status !== 200) return answer;
    const pull = (await answer.json()) as Record<string, unknown>;
    return new Response(JSON.stringify({ ...pull, ...current.report }), { status: 200, headers: answer.headers });
  };
}

async function started(key: string): Promise<Held> {
  const db = databases.get(key);
  if (db === undefined) throw new Error(`no database for ${key}`);
  for (const table of ["slopbot_fee_gates", "submission_fee_items", "slopbot_installations"]) await db.prepare(`DELETE FROM ${table}`).run();
  await db.prepare("INSERT INTO slopbot_installations (installation_id, account_id, account_login, account_type, created_at, source_updated_at) VALUES (?, 100, 'ada', 'User', ?, 1)").bind(installationId, iso(start)).run();
  const fake = githubFake();
  const world = fake.world;
  world.addUser({ id: 100, login: "ada" });
  world.addUser({ id: 301, login: "carol" });
  world.addRepo({ id: repositoryId, owner: "ada", name: "widgets" });
  world.addInstallation({ id: installationId, account: "ada", repositories: "all", permissions: { metadata: "read", issues: "write", pull_requests: "write" } });
  const issue = world.addIssue({ repo, author: "ada", title: "Wanted work" });
  world.addLabel(repo, { name: wantedLabel });
  const number = world.addPull({ repo, author: "carol", title: "Fee check", body: `Closes #${issue}`, headSha: "1".padStart(40, "0") });
  const holder: { state: Held | undefined } = { state: undefined };
  function current(): Held {
    if (holder.state === undefined) throw new Error("the driver state is not ready");
    return holder.state;
  }
  const clock = settableClock(start * 1000);
  const ports = Layer.mergeAll(
    Layer.succeed(Registry, {
      project: () => Effect.sync(() => viewOf(current())),
      byRepository: () => Effect.sync(() => viewOf(current())),
      byPath: (fullName: string) => Effect.sync(() => (fullName.toLowerCase() === repo ? { match: "CurrentPath" as const, registeredRepositoryId: String(repositoryId), project: viewOf(current()) } : undefined)),
      active: () => Effect.sync(() => [viewOf(current())]),
      pausedProjects: () => Effect.succeed([]),
      appendVaultRegistration: () => Effect.die(new Error("the fee driver registers no vault")),
      fence: () => Effect.die(new Error("the fee driver writes no registry fence")),
    }),
    Layer.succeed(RegistryManifests, {
      current: () => Effect.sync(() => [manifestRow()]),
      project: () => Effect.sync(() => manifestRow()),
    }),
    Layer.succeed(Restrictions, {
      account: () => Effect.succeed({ banned: false }),
      project: () => Effect.succeed({ restricted: false }),
      fence: () => Effect.die(new Error("the fee driver writes no restriction fence")),
      unbanned: () => Effect.die(new Error("the fee driver writes no restriction fence")),
    }),
    Layer.succeed(Enforcement, {
      project: () => Effect.succeed({ restriction: "Clear" as const, enforcementGeneration: 0, clearanceGeneration: "0" }),
      fence: () => Effect.die(new Error("the fee driver writes no enforcement fence")),
    }),
    Layer.succeed(SubmissionFeeRates, {
      all: () => Effect.succeed([]),
      newest: () => Effect.succeed(null),
      append: () => Effect.die(new Error("the fee driver appends no rate")),
    }),
    Layer.succeed(SubmissionFeeSetting, { since: () => Effect.sync(() => current().since) }),
    Layer.succeed(SubmissionFeeMode, { get mode() { return current().mode; } }),
    Layer.succeed(JobQueue, { send: (_job: Job) => Effect.void }),
  );
  function manifestRow() {
    return { projectId, active: true, revision: 1, manifest: current().manifest, manifestSha256: "0".repeat(64), updatedAt: iso(start) };
  }
  const http = Layer.provide(FetchHttpClient.layer, Layer.succeed(FetchHttpClient.Fetch, handlerOf(current, fake)));
  const githubLayer = Layer.provide(github({ authority: fake.authority, token: Redacted.make(fake.tokens.installation(installationId)), userAgent: "slopbot-fee-conformance" }), http);
  const settings = webhookSettings({ SLOPBOT_WEBHOOK_SECRET: "fee-conformance-secret", SLOPBOT_APP_USER_ID: String(fake.app.bot.id) });
  const runtime = ManagedRuntime.make(Layer.mergeAll(d1(db), webCrypto, clock.layer, ports, githubLayer, settings)) as unknown as ManagedRuntime.ManagedRuntime<never, never>;
  holder.state = { fake, runtime, clock, db, number, issue, key, gen: generation, nodeSeq: 0, appealSeq: 0, now: start, mode: "FeeLive", manifest: JSON.stringify({ id: projectId }), since: null, contributor: true, hidden: false, failLabels: false, labelAttempted: false, unreadLink: false, report: {} };
  return holder.state;
}

async function stateOf(key: string): Promise<Held> {
  const found = held.get(key);
  if (found !== undefined) return found;
  const made = await started(key);
  held.set(key, made);
  return made;
}

function realizeFacts(state: Held, facts: FeeFacts) {
  state.mode = facts.contractPublished ? facts.mode : "FeeOff";
  const submissionFee = settingValue(facts.feeSetting);
  state.manifest = JSON.stringify({ id: projectId, slopbot: submissionFee === undefined ? {} : { submissionFee } });
  state.since = facts.settingSince > 0 ? iso(facts.settingSince) : null;
  state.report = { ...state.report, created_at: iso(Math.max(1, facts.openedAt)) };
}

function realizeLink(state: Held, pull: PullFacts) {
  const world = state.fake.world;
  const read = world.pull(repo, state.number);
  const issue = world.item(repo, state.issue);
  const opened = Date.parse(read.createdAt);
  state.unreadLink = pull.invited === "LinkUnread";
  issue.timeline.splice(0);
  world.record(issue, "labeled", world.account("ada"), { label: { name: wantedLabel } });
  issue.timeline[0] = { ...issue.timeline[0], createdAt: new Date(pull.invited === "InvitedWork" ? opened - hour : opened + hour).toISOString() };
  read.labels = [...read.labels.filter((label) => label.name !== keepLabel), ...(pull.keepMarked ? [world.addLabel(repo, { name: keepLabel })] : [])];
  read.timeline.splice(0);
  if (pull.keepMarked && pull.keepMarkedAt > 0) {
    world.record(read, "labeled", world.account("ada"), { label: { name: keepLabel } });
    read.timeline[0] = { ...read.timeline[0], createdAt: iso(pull.keepMarkedAt) };
  }
}

async function realizePull(state: Held, pull: PullFacts) {
  state.contributor = pull.contributorScope;
  state.hidden = !pull.readable;
  realizeLink(state, pull);
  const nodeId = `PR_fee_${state.key}_g${state.gen}_s${++state.nodeSeq}`;
  state.report = { ...state.report, node_id: nodeId, state: pull.open && !pull.merged ? "open" : "closed", merged: pull.merged, draft: pull.draft, closed_at: pull.closedAt > 0 ? iso(pull.closedAt) : null };
  await state.db.prepare("UPDATE slopbot_installations SET removed_at = ? WHERE installation_id = ?").bind(pull.installationActive ? null : iso(start), installationId).run();
  await closeAppeal(state, nodeId, pull);
}

async function closeAppeal(state: Held, nodeId: string, pull: PullFacts) {
  const seq = ++state.appealSeq;
  const appealKey = `appeal:${nodeId}:${seq}`;
  if (!pull.appealOpen && pull.appealUpheldAt <= 0) return appealKey;
  const jobJson = JSON.stringify({ itemKind: "pull_request", number: state.number });
  await state.db.prepare("INSERT INTO slopbot_actions (review_key, repository_id, item_node_id, action, detail, created_at) VALUES (?, ?, ?, 'close', '', ?)").bind(`close:${nodeId}:${seq}`, repositoryId, nodeId, iso(start)).run();
  await state.db.prepare("INSERT INTO slopbot_appeals (appeal_key, repository_id, item_node_id, appellant_github_id, job_json, opened_at, due_at, resolved_at, resolution, resolved_by) VALUES (?, ?, ?, 1, ?, ?, ?, ?, ?, ?)").bind(
    appealKey,
    repositoryId,
    nodeId,
    jobJson,
    iso(start),
    iso(start + hour),
    pull.appealOpen ? null : iso(pull.appealUpheldAt),
    pull.appealOpen ? null : "upheld",
    pull.appealOpen ? null : "moderator",
  ).run();
  return appealKey;
}

async function resolverSend(state: Held, seq: number) {
  const id = `sfs_reopen_${state.key}_g${state.gen}_${seq}`;
  await state.db.prepare("INSERT INTO submission_fee_sends (id, network, mode, contract, deposits, resolver, tx_id, raw_tx, evm_nonce, maximum_native_wei, state, reason, block_number, created_at, updated_at, finalized_at) VALUES (?, 'base-mainnet', 'live', ?, '[{\"id\":1,\"refund\":false}]', ?, ?, '0x02deadbeef', ?, '900000000000', 'submitted', NULL, NULL, ?, ?, NULL)").bind(
    id,
    `0x${"1".repeat(40)}`,
    `0x${"2".repeat(40)}`,
    `0x${state.gen.toString(16).padStart(32, "0")}${seq.toString(16).padStart(32, "0")}`,
    seq,
    iso(state.now),
    iso(state.now),
  ).run();
  return id;
}

function jobOf(state: Held) {
  return { kind: "submission_fee" as const, deliveryId: `fee-${state.now}`, installationId, repositoryId, owner: "ada", repo: "widgets", itemKind: "pull_request" as const, number: state.number };
}

function pullOf(state: Held) {
  return { installationId, repositoryId, owner: "ada", repo: "widgets", number: state.number };
}

async function run<A>(state: Held, program: Effect.Effect<A, unknown, unknown>) {
  state.clock.set(state.now * 1000);
  return state.runtime.runPromiseExit(program as Effect.Effect<A, unknown, never>);
}

const GateRow = Schema.Struct({ state: Schema.String, updated_at: Schema.String, next_check_at: Schema.NullOr(Schema.String) });
const ItemRow = Schema.Struct({ paid_at: Schema.NullOr(Schema.String), outcome: Schema.NullOr(Schema.String) });

async function firstRow<S extends Schema.ConstraintDecoder<unknown>>(rowSchema: S, state: Held, statement: string): Promise<S["Type"] | null> {
  const [row] = (await state.db.prepare(statement).bind(repositoryId, state.number).all()).results;
  return row === undefined ? null : Schema.decodeUnknownSync(rowSchema)(row);
}

async function gateRow(state: Held) {
  return firstRow(GateRow, state, "SELECT state, updated_at, next_check_at FROM slopbot_fee_gates WHERE repository_id = ? AND pull_number = ?");
}

async function gated(state: Held, facts: FeeFacts) {
  realizeFacts(state, facts);
  return run(state, gateSubmissionFee({ target: { pull: pullOf(state), projectId, itemNodeId: "", appUser: state.fake.app.bot.id }, exemption: facts.exemption, mayAsk: facts.mayAsk }));
}

async function refreshed(state: Held, facts: FeeFacts, pull: PullFacts) {
  realizeFacts(state, facts);
  await realizePull(state, pull);
  const exit = await run(state, refreshSubmissionFee(jobOf(state)));
  return exit._tag === "Success" ? exit.value.outcome : "failed";
}

async function worker(state: Held, statement: string, ...values: SqlValue[]) {
  const result = await state.db.prepare(statement).bind(...values).run();
  return (result.meta.changes ?? 0) === 1 ? "accepted" : "refused";
}

function verdict(accepted: boolean): "accepted" | "refused" {
  return accepted ? "accepted" : "refused";
}

function liveMode(facts: FeeFacts) {
  return facts.mode === "FeeLive" && facts.contractPublished;
}

function settingEnabled(facts: FeeFacts) {
  const submissionFee = settingValue(facts.feeSetting);
  return storedSettingOf({ slopbot: submissionFee === undefined ? {} : { submissionFee } }).enabled;
}

async function dispatched(key: string, event: Event): Promise<"accepted" | "refused"> {
  const state = await stateOf(key);
  const before = await gateRow(state);
  const item = await firstRow(ItemRow, state, "SELECT paid_at, outcome FROM submission_fee_items WHERE repository_id = ? AND pull_number = ?");
  const present = item !== null;
  const paid = item !== null && item.paid_at !== null;
  const inFlight = before?.state === "asking" && Date.parse(before.updated_at) > (state.now - 600) * 1000;
  const stands = before?.state === "asked" || (before?.state === "asking" && !inFlight);
  const reachable = (pull: PullFacts) => pull.installationActive && pull.readable;
  switch (event.type) {
    case "elapse":
      if (event.seconds <= 0) return "refused";
      state.now += event.seconds;
      return "accepted";
    case "record":
      if (event.facts.mode !== "FeeDryRun" || before !== null) return "refused";
      await gated(state, event.facts);
      return verdict((await gateRow(state))?.state === "recorded");
    case "claimAsk": {
      if (!liveMode(event.facts) || !settingEnabled(event.facts) || event.facts.exemption !== "NotExempt" || !event.facts.mayAsk || before?.state === "asked" || before?.state === "paid") return "refused";
      state.failLabels = true;
      state.labelAttempted = false;
      await gated(state, event.facts);
      state.failLabels = false;
      const after = await gateRow(state);
      const claimed = state.labelAttempted && after?.state === "asking";
      if (claimed) await state.db.prepare("UPDATE slopbot_fee_gates SET updated_at = ? WHERE repository_id = ? AND pull_number = ?").bind(iso(state.now), repositoryId, state.number).run();
      return verdict(claimed);
    }
    case "failAsk": {
      if (!inFlight || before === null) return "refused";
      const exit = await run(state, handBackLease(pullOf(state), before.updated_at, iso(Math.floor(Date.parse(before.updated_at) / 1000) - 600)));
      return verdict(exit._tag === "Success");
    }
    case "confirmAsk": {
      if (event.commentId <= 0 || before?.state !== "asking") return "refused";
      const exit = await run(state, Effect.gen(function* () {
        yield* addLabels({ ref: pullOf(state), projectId, number: state.number, itemNodeId: "" }, [feeNeededLabel]);
        yield* markAsked(pullOf(state), event.commentId, iso(state.now), iso(state.now + 86_400));
      }));
      return verdict(exit._tag === "Success" && (await gateRow(state))?.state === "asked");
    }
    case "release":
      if (event.commentId <= 0 || !liveMode(event.facts) || !present || paid || !stands || (settingEnabled(event.facts) && event.facts.exemption !== "Exempt")) return "refused";
      await gated(state, event.facts);
      return verdict((await gateRow(state))?.state === "released");
    case "releaseChecked":
      if (event.commentId <= 0 || !present || paid || !reachable(event.pull) || !stands || settingEnabled(event.facts)) return "refused";
      return verdict((await refreshed(state, event.facts, event.pull)) === "submission fee released: setting off");
    case "deferCheck":
      if (!present || !paid || !reachable(event.pull) || !inFlight) return "refused";
      return verdict((await refreshed(state, event.facts, event.pull)) === "submission fee ask in progress");
    case "refreshPaid": {
      if (event.commentId <= 0 || !present || !paid || !reachable(event.pull) || inFlight) return "refused";
      const send = event.sendRecorded ? await resolverSend(state, ++state.appealSeq) : undefined;
      const outcome = await refreshed(state, event.facts, event.pull);
      if (send !== undefined) await state.db.prepare("UPDATE submission_fee_sends SET state = 'failed', reason = 'conformance', updated_at = ? WHERE id = ?").bind(iso(state.now), send).run();
      return verdict(outcome === "submission fee paid" || outcome.startsWith("submission fee: "));
    }
    case "reopenKept": {
      const nodeId = typeof state.report.node_id === "string" ? state.report.node_id : state.fake.world.pull(repo, state.number).nodeId;
      const appealKey = await closeAppeal(state, nodeId, event.pull);
      const send = event.sendRecorded ? await resolverSend(state, state.appealSeq) : undefined;
      const exit = event.pull.merged && !event.pull.appealOpen && event.pull.appealUpheldAt <= 0
        ? await run(state, reopenKeptOnMerge({ repositoryId, pullNumber: state.number }, iso(state.now)))
        : await run(state, reopenKeptFee(appealKey, iso(state.now)));
      if (send !== undefined) await state.db.prepare("UPDATE submission_fee_sends SET state = 'failed', reason = 'conformance', updated_at = ? WHERE id = ?").bind(iso(state.now), send).run();
      return verdict(exit._tag === "Success" && exit.value === true);
    }
    case "deferUnreachable": {
      if (reachable(event.pull)) return "refused";
      const outcome = await refreshed(state, event.facts, event.pull);
      return verdict(outcome === "installation removed or suspended" || outcome === "pull request not readable");
    }
    case "closeUnpaid":
      if (!present || paid || !reachable(event.pull) || before?.state !== "asked") return "refused";
      return verdict((await refreshed(state, event.facts, event.pull)) === "submission fee unpaid; pull request closed");
    case "askAgain":
      if (event.commentId <= 0 || !present || paid || !reachable(event.pull) || before?.state !== "paid") return "refused";
      return verdict((await refreshed(state, event.facts, event.pull)) === "submission fee payment withdrawn; asked again");
    case "clearCheck":
      if (!present || paid || !reachable(event.pull) || before?.state === "paid" || (stands && !settingEnabled(event.facts))) return "refused";
      return verdict((await refreshed(state, event.facts, event.pull)) === "submission fee not paid");
    case "observePaid":
      if (event.paidAt <= 0) return "refused";
      return worker(state, "UPDATE submission_fee_items SET paid_at = ?, paid_network = 'base-mainnet', paid_deposit_id = 1 WHERE repository_id = ? AND pull_number = ? AND paid_at IS NULL", iso(event.paidAt), repositoryId, state.number);
    case "observeWithdrawn":
      return worker(state, "UPDATE submission_fee_items SET paid_at = NULL, paid_network = NULL, paid_deposit_id = NULL WHERE repository_id = ? AND pull_number = ? AND paid_at IS NOT NULL AND outcome IS NULL", repositoryId, state.number);
    case "observeSettled": {
      const final = finals[event.settledAs];
      if (final === null) return "refused";
      return worker(state, "UPDATE submission_fee_items SET outcome = ?, outcome_at = ? WHERE repository_id = ? AND pull_number = ? AND paid_at IS NOT NULL AND outcome = ?", final, iso(state.now), repositoryId, state.number, final === "refunded" ? "refund_due" : "kept_due");
    }
    case "dispatch": {
      realizeFacts(state, event.facts);
      const exit = await run(state, dispatchFeeChecks());
      return verdict(exit._tag === "Success" && exit.value === 1);
    }
  }
}

async function observed(key: string): Promise<Observed> {
  const state = await stateOf(key);
  const gate = await gateRow(state);
  const item = await firstRow(ItemRow, state, "SELECT paid_at, outcome FROM submission_fee_items WHERE repository_id = ? AND pull_number = ?");
  const labels = state.fake.world.pull(repo, state.number).labels;
  return {
    gate: gate === null ? "NoGate" : states[gate.state] ?? "NoGate",
    present: item !== null,
    paid: item?.paid_at !== null && item !== null,
    settlement: item?.outcome === null || item === null ? "NoSettlement" : settlements[item.outcome] ?? "NoSettlement",
    labelNeeded: labels.some((label) => label.name === "slopbot:fee-needed"),
    labelPaid: labels.some((label) => label.name === "slopbot:fee-paid"),
  };
}

function view(state: FeeGate): Observed {
  return { gate: state.gate, present: state.feeItem.present, paid: state.feeItem.paid, settlement: state.feeItem.settlement, labelNeeded: state.labelNeeded, labelPaid: state.labelPaid };
}

export const driver: Driver<Observed> & AsyncDisposable = {
  reset: async () => {
    generation++;
    for (const state of held.values()) await state.runtime.dispose();
    held.clear();
  },
  dispatch: (key, event: Event) => dispatched(key, event),
  observe: (key) => observed(key),
  [Symbol.asyncDispose]: async () => {
    for (const state of held.values()) await state.runtime.dispose();
    await mf.dispose();
  },
};

export const options: Options<Observed> = { keys, view, walks: 4, steps: 12 };
