// spec/contributor/traceLicensing.md, "Before retirement the earlier contracts could turn the setting on and license a finalized trace"; spec/contributor/traceLicensing.md, "Retirement withdraws every active licence and setting once with a program_retired record"; spec/contributor/traceLicensing.md, "After retirement nothing grants a licence or turns the setting on"
import { createHash } from "node:crypto";
import { Context, Layer } from "effect";
import { HttpRouter } from "effect/http";
import { webCrypto } from "@repo/platform/crypto";
import { d1 } from "@repo/platform/d1";
import { outbound } from "@repo/platform/http";
import { rolesFrom } from "@repo/platform/roles";
import { openMemoryD1 } from "@repo/platform/sqliteD1";
import { readMigrations } from "@repo/platform/testing/paths";
import { Execution } from "@repo/platform/worker";
import { CallerLive } from "@repo/backend/caller";
import { AccountRoutes, accountSettings } from "@repo/backend/points";
import type { Driver, Options } from "../../gen/contributor__traceLicensing.conformance.ts";
import type { Event, LicenceEventKind, LicenceState, Licensing, Reply, TraceRecord } from "../../gen/contributor__traceLicensing.ts";
import { traceCollectionRoutes } from "../../src/traces/collection.vibe";

const origin = "http://localhost:8788";
const at = "2026-11-20T12:00:00.000Z";
const holder = { githubId: "7301", login: "licence-holder" };
const requester = { githubId: "7302", login: "licence-requester" };
const runOf: Readonly<Record<number, string>> = { 1: "licensing-run-1", 2: "licensing-run-2" };

const migrations = readMigrations();
const retirement = migrations.findIndex((migration) => migration.file.startsWith("0212_"));
const memory = openMemoryD1(migrations.slice(0, retirement));
const db = memory.database;

const services = Layer.provideMerge(
  Layer.mergeAll(CallerLive, accountSettings({ SLOP_ENVIRONMENT: "local", PAYMENTS_ALLOWED_ORIGIN: origin, TRACE_AUTH_SECRET: "trace-licensing-driver-secret-000000000001", SLOP_IDENTITY: { fetch: () => Promise.reject(new Error("the licensing driver signs nobody in")) } })),
  Layer.mergeAll(d1(db), webCrypto, outbound, rolesFrom({ ADMIN_GITHUB_IDS: "", PROJECT_MODERATOR_GITHUB_IDS: "" })),
);
const routes = Layer.mergeAll(traceCollectionRoutes, AccountRoutes) as Layer.Layer<never, never, HttpRouter.HttpRouter>;
const web = HttpRouter.toWebHandler(Layer.provideMerge(routes, services), { disableLogger: true });
const execution = Context.make(Execution, { context: { waitUntil: () => undefined } });

const tokenOf = (githubId: string) => `d${githubId.padStart(20, "0")}${"1".repeat(8)}${"z".repeat(35)}`;
const hashOf = (text: string) => createHash("sha256").update(text).digest("hex");
const cookieOf = (githubId: string) => `__Host-slop_points=${tokenOf(githubId)}`;

interface Answer {
  readonly status: number;
  readonly error: unknown;
}

const sent = async (method: "PUT" | "POST", path: string, githubId: string, body: unknown): Promise<Answer> => {
  const response = await web.handler(new Request(`${origin}${path}`, { method, headers: { cookie: cookieOf(githubId), origin, "content-type": "application/json", "cf-connecting-ip": "203.0.113.7" }, body: JSON.stringify(body) }), execution);
  const text = await response.text();
  const parsed: unknown = text === "" ? null : JSON.parse(text);
  return { status: response.status, error: typeof parsed === "object" && parsed !== null && "error" in parsed ? parsed.error : null };
};

const retiredAnswer = (answer: Answer) => answer.status === 410 && answer.error === "licensing_retired";

const one = async <T>(query: string, ...params: ReadonlyArray<string | number>): Promise<T> => (await db.prepare(query).bind(...params).all()).results[0] as T;

const written = async (statements: ReadonlyArray<readonly [string, ...ReadonlyArray<string | number>]>) => {
  const results = await db.batch(statements.map(([query, ...params]) => db.prepare(query).bind(...params)));
  return results.reduce((sum, result) => sum + result.meta.changes, 0);
};

const isRetired = async () => (await one<{ readonly found: number }>("SELECT count(*) AS found FROM sqlite_master WHERE type = 'trigger' AND name = 'trace_licences_retired_insert'")).found === 1;
const isClosed = async () => (await one<{ readonly closed: number }>("SELECT closed_at IS NOT NULL AS closed FROM points_members WHERE github_id = ?", holder.githubId)).closed === 1;

const enabledSql = "EXISTS (SELECT 1 FROM trace_licensing_settings WHERE github_id = ? AND enabled = 1)";

const earlierSetting = (turnedOn: boolean) => turnedOn
  ? written([
    [`INSERT INTO trace_licensing_events (github_id, kind, terms_version, affected_count, at) SELECT ?, 'enabled', 'private-trace-v3', 0, ? WHERE NOT ${enabledSql}`, holder.githubId, at, holder.githubId],
    ["INSERT INTO trace_licensing_settings (github_id, enabled, provider_terms_confirmed, changed_at) VALUES (?, 1, 1, ?) ON CONFLICT (github_id) DO UPDATE SET enabled = 1, provider_terms_confirmed = 1, changed_at = excluded.changed_at", holder.githubId, at],
  ])
  : written([
    [`INSERT INTO trace_licensing_events (github_id, kind, terms_version, affected_count, at) SELECT ?, 'disabled', 'private-trace-v3', (SELECT count(*) FROM trace_licences WHERE github_id = ? AND state = 'licensed'), ? WHERE ${enabledSql}`, holder.githubId, holder.githubId, at, holder.githubId],
    [`INSERT INTO trace_licence_events (run_id, github_id, kind, reason, account_event_id, at) SELECT licence.run_id, licence.github_id, 'withdrawn', 'setting_off', (SELECT MAX(id) FROM trace_licensing_events WHERE github_id = ? AND kind = 'disabled'), ? FROM trace_licences licence WHERE licence.github_id = ? AND licence.state = 'licensed' AND ${enabledSql} ORDER BY licence.run_id`, holder.githubId, at, holder.githubId, holder.githubId],
    [`UPDATE trace_licences SET state = 'withdrawn', updated_at = ? WHERE github_id = ? AND state = 'licensed' AND ${enabledSql}`, at, holder.githubId, holder.githubId],
    ["UPDATE trace_licensing_settings SET enabled = 0, changed_at = ? WHERE github_id = ? AND enabled = 1", at, holder.githubId],
  ]);

const earlierGrant = (runId: string) => {
  const eligible = `${enabledSql} AND EXISTS (SELECT 1 FROM trace_runs WHERE id = ? AND github_user_id = ? AND state = 'finalized') AND NOT EXISTS (SELECT 1 FROM trace_licences WHERE run_id = ? AND state = 'licensed')`;
  const guard = [holder.githubId, runId, holder.githubId, runId] as const;
  return written([
    [`INSERT INTO trace_licensing_events (github_id, kind, terms_version, affected_count, at) SELECT ?, 'opted_in', 'private-trace-v3', 1, ? WHERE ${eligible}`, holder.githubId, at, ...guard],
    [`INSERT INTO trace_licence_events (run_id, github_id, kind, reason, account_event_id, at) SELECT ?, ?, 'granted', 'opt_in', (SELECT MAX(id) FROM trace_licensing_events WHERE github_id = ? AND kind = 'opted_in'), ? WHERE ${eligible}`, runId, holder.githubId, holder.githubId, at, ...guard],
    [`INSERT INTO trace_licences (run_id, github_id, state, basis, updated_at) SELECT ?, ?, 'licensed', 'opt_in', ? WHERE ${eligible} ON CONFLICT (run_id) DO UPDATE SET state = 'licensed', basis = 'opt_in', updated_at = excluded.updated_at`, runId, holder.githubId, at, ...guard],
  ]);
};

const finalized = (runId: string) => written([[
  "UPDATE trace_runs SET state = 'finalized', trace_sha256 = ?, finalized_at = ? WHERE id = ? AND state = 'awaiting_trace'",
  hashOf(runId), at, runId,
]]);

const retire = async () => {
  for (const migration of migrations.slice(retirement)) await db.exec(migration.sql);
};

const licenceStates: Readonly<Record<string, LicenceState>> = { licensed: "LicenceActive", withdrawn: "LicenceWithdrawn" };

const traceRecord = async (runId: string): Promise<TraceRecord> => {
  const row = await one<{ readonly state: string; readonly licence: string | null; readonly kind: string | null; readonly reason: string | null }>(
    `SELECT run.state, licence.state AS licence, last.kind, last.reason FROM trace_runs run
      LEFT JOIN trace_licences licence ON licence.run_id = run.id
      LEFT JOIN trace_licence_events last ON last.id = (SELECT MAX(id) FROM trace_licence_events WHERE run_id = run.id)
      WHERE run.id = ?`, runId);
  const lastEvent: LicenceEventKind = row.kind === null ? "NoLicenceEvent" : row.kind === "granted" ? "GrantedEvent" : row.reason === "program_retired" ? "RetiredEvent" : "WithdrawnEvent";
  return { finalized: row.state === "finalized", licence: row.licence === null ? "LicenceNone" : licenceStates[row.licence] ?? "LicenceNone", lastEvent };
};

let reply: Reply = "ReplyNone";

const settled = (next: Reply) => {
  reply = next;
  return "accepted" as const;
};

const refusedRoute = async (path: string, method: "PUT" | "POST", body: unknown) => {
  const answer = await sent(method, path, holder.githubId, body);
  if (retiredAnswer(answer) || (answer.status === 401 && await isClosed())) return "refused" as const;
  throw new Error(`${method} ${path} answered ${answer.status} ${String(answer.error)} after retirement`);
};

const send = async (event: Event) => {
  const retired = await isRetired();
  switch (event.type) {
    case "recordEarlierSetting":
      if (retired) return refusedRoute("/api/v1/traces/licensing", "PUT", { enabled: event.turnedOn });
      await earlierSetting(event.turnedOn);
      return settled("ReplyRecorded");
    case "recordEarlierGrant": {
      const runId = runOf[event.slot];
      if (runId === undefined) return "refused" as const;
      if (retired) return refusedRoute("/api/v1/traces/licences", "POST", { runIds: [runId] });
      return await earlierGrant(runId) > 0 ? settled("ReplyRecorded") : "refused" as const;
    }
    case "retire":
      if (retired) return "refused" as const;
      await retire();
      return settled("ReplyRecorded");
    case "finalize": {
      const runId = runOf[event.slot];
      if (runId === undefined) return "refused" as const;
      return await finalized(runId) > 0 ? settled("ReplyNone") : "refused" as const;
    }
    case "requestLicensing": {
      if (!retired) return "refused" as const;
      const requests = async (githubId: string) => [await sent("PUT", "/api/v1/traces/licensing", githubId, { enabled: true }), await sent("POST", "/api/v1/traces/licences", githubId, { runIds: [runOf[1]] })];
      const describe = (answers: ReadonlyArray<Answer>) => answers.map((answer) => `${answer.status} ${String(answer.error)}`).join(", ");
      const closed = await isClosed();
      if (closed) {
        const closedAnswers = await requests(holder.githubId);
        if (!closedAnswers.every((answer) => answer.status === 401)) throw new Error(`the closed account's licensing requests answered ${describe(closedAnswers)}`);
      }
      const answers = await requests(closed ? requester.githubId : holder.githubId);
      if (!answers.every(retiredAnswer)) throw new Error(`the licensing routes answered ${describe(answers)} after retirement`);
      return settled("ReplyRetired");
    }
    case "close": {
      if (!retired) return "refused" as const;
      const answer = await sent("POST", "/api/v1/points/account/close", holder.githubId, { login: holder.login });
      if (answer.status === 200) return settled("ReplyNone");
      if (answer.status === 401) return "refused" as const;
      throw new Error(`closing the account answered ${answer.status} ${String(answer.error)}`);
    }
  }
};

const seed = () => written([
  ...[holder, requester].flatMap((member) => [
    ["INSERT INTO points_members (actor_id, github_id, login, joined_at, public) VALUES (?, ?, ?, ?, 1)", `actor-${member.githubId}`, member.githubId, member.login, at] as const,
    ["INSERT INTO points_sessions (token_hash, actor_id, expires_at) VALUES (?, ?, ?)", hashOf(tokenOf(member.githubId)), `actor-${member.githubId}`, new Date(Date.now() + 30 * 60 * 1000).toISOString()] as const,
  ]),
  ...Object.values(runOf).map((runId) => [
    "INSERT INTO trace_runs (id, client_run_id, github_user_id, github_login, project_id, repository, project_policy_revision, provider, model, client, client_version, state, trace_sha256, created_at, finalized_at, create_idempotency_key, terms_version) VALUES (?, ?, ?, ?, 'slop-test', 'slop-test/widget', 'rev-1', 'anthropic', 'claude-opus-4-1', 'claude-code', '2.0.0', 'awaiting_trace', NULL, ?, NULL, ?, 'private-trace-v3')",
    runId, `client-${runId}`, holder.githubId, holder.login, at, `create-${runId}`,
  ] as const),
]);

export const driver: Driver & AsyncDisposable = {
  reset: async () => {
    memory.reset();
    reply = "ReplyNone";
    await seed();
  },
  dispatch: (_key, event) => send(event),
  observe: async (): Promise<Licensing> => {
    const account = await one<{ readonly enabled: number; readonly retirements: number }>(
      "SELECT COALESCE((SELECT enabled FROM trace_licensing_settings WHERE github_id = ?), 0) AS enabled, (SELECT count(*) FROM trace_licensing_events WHERE github_id = ? AND kind = 'program_retired') AS retirements",
      holder.githubId, holder.githubId);
    return {
      retired: await isRetired(),
      on: account.enabled === 1,
      closed: await isClosed(),
      trace1: await traceRecord(runOf[1] ?? ""),
      trace2: await traceRecord(runOf[2] ?? ""),
      retirementEvents: account.retirements,
      reply,
    };
  },
  [Symbol.asyncDispose]: async () => {
    await web.dispose();
    memory.close();
  },
};

export const options: Options = { keys: ["account"], walks: 200 };
