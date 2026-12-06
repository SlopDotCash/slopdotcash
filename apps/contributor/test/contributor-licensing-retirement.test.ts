// spec/contributor/traceLicensing.md, "Retirement withdraws every active licence and setting once with a program_retired record"; spec/contributor/traceLicensing.md, "After retirement nothing grants a licence or turns the setting on"
import { createHash } from "node:crypto";
import { Context, Layer } from "effect";
import { HttpRouter } from "effect/http";
import { afterAll, expect, test } from "vitest";
import { webCrypto } from "@repo/platform/crypto";
import { d1 } from "@repo/platform/d1";
import { outbound } from "@repo/platform/http";
import { rolesFrom } from "@repo/platform/roles";
import { openMemoryD1 } from "@repo/platform/sqliteD1";
import { readMigrations } from "@repo/platform/testing/paths";
import { Execution } from "@repo/platform/worker";
import { CallerLive } from "@repo/backend/caller";
import { AccountRoutes, accountSettings } from "@repo/backend/points";
import { traceCollectionRoutes } from "../src/traces/collection.vibe";

const origin = "http://localhost:8788";
const earlier = "2026-10-01T12:00:00.000Z";
const holder = { githubId: "7401", login: "retired-holder" };
const settingOnly = { githubId: "7402", login: "retired-setting" };
const alreadyOff = { githubId: "7403", login: "retired-off" };

const migrations = readMigrations();
const retirement = migrations.findIndex((migration) => migration.file.startsWith("0212_"));
const memory = openMemoryD1(migrations.slice(0, retirement));
const db = memory.database;

const services = Layer.provideMerge(
  Layer.mergeAll(CallerLive, accountSettings({ SLOP_ENVIRONMENT: "local", PAYMENTS_ALLOWED_ORIGIN: origin, TRACE_AUTH_SECRET: "licensing-retirement-journey-secret-000001", SLOP_IDENTITY: { fetch: () => Promise.reject(new Error("the retirement journey signs nobody in")) } })),
  Layer.mergeAll(d1(db), webCrypto, outbound, rolesFrom({ ADMIN_GITHUB_IDS: "", PROJECT_MODERATOR_GITHUB_IDS: "" })),
);
const routes = Layer.mergeAll(traceCollectionRoutes, AccountRoutes) as Layer.Layer<never, never, HttpRouter.HttpRouter>;
const web = HttpRouter.toWebHandler(Layer.provideMerge(routes, services), { disableLogger: true });
const execution = Context.make(Execution, { context: { waitUntil: () => undefined } });

afterAll(async () => {
  await web.dispose();
  memory.close();
});

const tokenOf = (githubId: string) => `d${githubId.padStart(20, "0")}${"1".repeat(8)}${"z".repeat(35)}`;
const hashOf = (text: string) => createHash("sha256").update(text).digest("hex");

const call = async (method: "GET" | "PUT" | "POST", path: string, member: { readonly githubId: string }, body?: unknown) => {
  const response = await web.handler(new Request(`${origin}${path}`, {
    method,
    headers: { cookie: `__Host-slop_points=${tokenOf(member.githubId)}`, origin, "content-type": "application/json", "cf-connecting-ip": "203.0.113.9", "x-slop-expected-github-id": member.githubId },
    ...body === undefined ? {} : { body: JSON.stringify(body) },
  }), execution);
  const text = await response.text();
  const parsed: unknown = text === "" ? null : JSON.parse(text);
  return { status: response.status, error: typeof parsed === "object" && parsed !== null && "error" in parsed ? parsed.error : null };
};

const rows = async (query: string, ...params: ReadonlyArray<string | number>) => (await db.prepare(query).bind(...params).all()).results;

const statement = (query: string, ...params: ReadonlyArray<string | number>) => db.prepare(query).bind(...params);

const licensing = async () => ({
  settings: await rows("SELECT github_id, enabled, provider_terms_confirmed, changed_at FROM trace_licensing_settings ORDER BY github_id"),
  licences: await rows("SELECT run_id, github_id, state, basis, updated_at FROM trace_licences ORDER BY run_id"),
  accountEvents: await rows("SELECT id, github_id, kind, terms_version, affected_count, at FROM trace_licensing_events ORDER BY id"),
  licenceEvents: await rows("SELECT id, run_id, github_id, kind, reason, account_event_id, at FROM trace_licence_events ORDER BY id"),
});

const finalizedRun = (runId: string, member: { readonly githubId: string; readonly login: string }) => statement(
  "INSERT INTO trace_runs (id, client_run_id, github_user_id, github_login, project_id, repository, project_policy_revision, provider, model, client, client_version, state, trace_sha256, created_at, finalized_at, create_idempotency_key, terms_version) VALUES (?, ?, ?, ?, 'slop-test', 'slop-test/widget', 'rev-1', 'anthropic', 'claude-opus-4-1', 'claude-code', '2.0.0', 'finalized', ?, ?, ?, ?, 'private-trace-v3')",
  runId, `client-${runId}`, member.githubId, member.login, hashOf(runId), earlier, earlier, `create-${runId}`,
);

const earlierGrant = (runId: string, member: { readonly githubId: string }) => [
  statement("INSERT INTO trace_licensing_events (github_id, kind, terms_version, affected_count, at) VALUES (?, 'opted_in', 'private-trace-v3', 1, ?)", member.githubId, earlier),
  statement("INSERT INTO trace_licence_events (run_id, github_id, kind, reason, account_event_id, at) VALUES (?, ?, 'granted', 'opt_in', (SELECT MAX(id) FROM trace_licensing_events WHERE github_id = ?), ?)", runId, member.githubId, member.githubId, earlier),
  statement("INSERT INTO trace_licences (run_id, github_id, state, basis, updated_at) VALUES (?, ?, 'licensed', 'opt_in', ?)", runId, member.githubId, earlier),
];

const earlierSettingOn = (member: { readonly githubId: string }) => [
  statement("INSERT INTO trace_licensing_events (github_id, kind, terms_version, affected_count, at) VALUES (?, 'enabled', 'private-trace-v3', 0, ?)", member.githubId, earlier),
  statement("INSERT INTO trace_licensing_settings (github_id, enabled, provider_terms_confirmed, changed_at) VALUES (?, 1, 1, ?)", member.githubId, earlier),
];

test(`Retiring trace licensing withdraws each earlier licence and setting once, then the licensing routes and account closure write nothing (spec/contributor/traceLicensing.md, "Retirement withdraws every active licence and setting once with a program_retired record"; spec/contributor/traceLicensing.md, "After retirement nothing grants a licence or turns the setting on")`, async () => {
  const sessionExpiry = new Date(Date.now() + 30 * 60 * 1000).toISOString();
  await db.batch([
    ...[holder, settingOnly, alreadyOff].flatMap((member) => [
      statement("INSERT INTO points_members (actor_id, github_id, login, joined_at, public) VALUES (?, ?, ?, ?, 1)", `actor-${member.githubId}`, member.githubId, member.login, earlier),
      statement("INSERT INTO points_sessions (token_hash, actor_id, expires_at) VALUES (?, ?, ?)", hashOf(tokenOf(member.githubId)), `actor-${member.githubId}`, sessionExpiry),
    ]),
    finalizedRun("retired-run-a", holder),
    finalizedRun("retired-run-b", holder),
    finalizedRun("retired-run-off", alreadyOff),
    ...earlierSettingOn(holder),
    ...earlierGrant("retired-run-a", holder),
    ...earlierGrant("retired-run-b", holder),
    ...earlierSettingOn(settingOnly),
    ...earlierSettingOn(alreadyOff),
    ...earlierGrant("retired-run-off", alreadyOff),
    statement("INSERT INTO trace_licensing_events (github_id, kind, terms_version, affected_count, at) VALUES (?, 'disabled', 'private-trace-v3', 1, ?)", alreadyOff.githubId, earlier),
    statement("INSERT INTO trace_licence_events (run_id, github_id, kind, reason, account_event_id, at) VALUES ('retired-run-off', ?, 'withdrawn', 'setting_off', (SELECT MAX(id) FROM trace_licensing_events WHERE github_id = ?), ?)", alreadyOff.githubId, alreadyOff.githubId, earlier),
    statement("UPDATE trace_licences SET state = 'withdrawn', updated_at = ? WHERE run_id = 'retired-run-off'", earlier),
    statement("UPDATE trace_licensing_settings SET enabled = 0, changed_at = ? WHERE github_id = ?", earlier, alreadyOff.githubId),
  ]);
  const before = await licensing();

  for (const migration of migrations.slice(retirement)) await db.exec(migration.sql);
  const retired = await licensing();
  const retiredAt = retired.accountEvents.find((row) => row.kind === "program_retired")?.at;
  const accountEvent = (githubId: string) => retired.accountEvents.find((row) => row.kind === "program_retired" && row.github_id === githubId)?.id;

  const refusals = [
    await call("PUT", "/api/v1/traces/licensing", holder, { enabled: true }),
    await call("POST", "/api/v1/traces/licences", holder, { runIds: ["retired-run-a"] }),
    await call("PUT", "/api/v1/traces/licensing", settingOnly, { enabled: true }),
    await call("POST", "/api/v1/traces/licences", alreadyOff, { runIds: ["retired-run-off"] }),
  ];
  const afterRefusals = await licensing();
  const listedBeforeClose = await call("GET", "/api/v1/traces/me", holder);
  const closed = await call("POST", "/api/v1/points/account/close", holder, { login: holder.login });
  const afterClose = await licensing();
  const listedAfterClose = await call("GET", "/api/v1/traces/me", holder);

  expect(typeof retiredAt).toBe("string");
  expect({
    settings: retired.settings.map(({ github_id, enabled }) => ({ github_id, enabled })),
    licences: retired.licences.map(({ run_id, state }) => ({ run_id, state })),
    newAccountEvents: retired.accountEvents.slice(before.accountEvents.length),
    newLicenceEvents: retired.licenceEvents.slice(before.licenceEvents.length).map(({ id: _id, ...row }) => row),
    earlierHistoryKept: { accounts: retired.accountEvents.slice(0, before.accountEvents.length), licences: retired.licenceEvents.slice(0, before.licenceEvents.length) },
    refusals,
    afterRefusals,
    listedBeforeClose: listedBeforeClose.status,
    closed,
    afterClose,
    listedAfterClose,
  }).toEqual({
    settings: [{ github_id: holder.githubId, enabled: 0 }, { github_id: settingOnly.githubId, enabled: 0 }, { github_id: alreadyOff.githubId, enabled: 0 }],
    licences: [{ run_id: "retired-run-a", state: "withdrawn" }, { run_id: "retired-run-b", state: "withdrawn" }, { run_id: "retired-run-off", state: "withdrawn" }],
    newAccountEvents: [
      { id: accountEvent(holder.githubId), github_id: holder.githubId, kind: "program_retired", terms_version: "private-trace-v4", affected_count: 2, at: retiredAt },
      { id: accountEvent(settingOnly.githubId), github_id: settingOnly.githubId, kind: "program_retired", terms_version: "private-trace-v4", affected_count: 0, at: retiredAt },
    ],
    newLicenceEvents: [
      { run_id: "retired-run-a", github_id: holder.githubId, kind: "withdrawn", reason: "program_retired", account_event_id: accountEvent(holder.githubId), at: retiredAt },
      { run_id: "retired-run-b", github_id: holder.githubId, kind: "withdrawn", reason: "program_retired", account_event_id: accountEvent(holder.githubId), at: retiredAt },
    ],
    earlierHistoryKept: { accounts: before.accountEvents, licences: before.licenceEvents },
    refusals: [
      { status: 410, error: "licensing_retired" },
      { status: 410, error: "licensing_retired" },
      { status: 410, error: "licensing_retired" },
      { status: 410, error: "licensing_retired" },
    ],
    afterRefusals: retired,
    listedBeforeClose: 200,
    closed: { status: 200, error: null },
    afterClose: retired,
    listedAfterClose: { status: 401, error: "unauthorized" },
  });
});
