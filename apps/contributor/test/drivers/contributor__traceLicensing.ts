// spec/contributor/traceLicensing.md, "A licence that ended is never granted again"; spec/contributor/traceLicensing.md, "The clock, private-intake observation and ban state come from their owning services"
import { createHash } from "node:crypto";
import { mkdtempSync, readdirSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Cause, Effect, Exit, Layer, ManagedRuntime } from "effect";
import type { SqlValue } from "@repo/platform/bindings";
import { webCrypto } from "@repo/platform/crypto";
import { d1, sql } from "@repo/platform/d1";
import { database, migrate, startWorker, storage } from "@repo/platform/testing";
import { settableClock } from "@repo/platform/testing/clock";
import { migrationsDir } from "@repo/platform/testing/paths";
import { Restrictions } from "@repo/ports/backend";
import { IntakeHealthLive } from "@repo/operations/live";
import type { Driver, Options } from "../../gen/contributor__traceLicensing.conformance.ts";
import { serverRuntime } from "../../gen/contributor__traceServer.effect.vibe";
import { type Event, type Licensing, type TraceRecord, emptyTrace } from "../../gen/contributor__traceLicensing.ts";
import { traceObjects } from "../../src/traces/objects.vibe";
import { type RunLocator, type Settled, attachPut, beginPut, createIntent, createRun, finalize, writeBytes } from "../../src/traces/store.vibe";

const account = "7000001";
const actor = 7000001;
const login = "licence-holder";
const retiredAt = "0212_trace_licensing_retired";
const terms = "private-trace-v3";
const earlier = mkdtempSync(join(tmpdir(), "licences-"));
const later = mkdtempSync(join(tmpdir(), "retired-"));
for (const file of readdirSync(migrationsDir).filter((name) => name.endsWith(".sql"))) {
  symlinkSync(join(migrationsDir, file), join(file < retiredAt ? earlier : later, file));
}

const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");

const applyMigrations = async (mf: Awaited<ReturnType<typeof startWorker>>, directory: string) => {
  const failed = (await migrate(mf, "SLOP_DB", directory)).find((applied) => applied.error !== undefined);
  if (failed !== undefined) throw new Error(`migration ${failed.file} failed: ${failed.error}`);
};

const boot = async (directory: string) => {
  const mf = startWorker({ d1: { SLOP_DB: "licence-conformance" }, r2: ["PRIVATE_TRACES"] });
  await applyMigrations(mf, directory);
  const db = await database(mf, "SLOP_DB");
  const objects = traceObjects(await storage(mf, "PRIVATE_TRACES")).pipe(Layer.provide(webCrypto));
  const restrictions = Layer.succeed(Restrictions, {
    account: () => Effect.succeed({ banned: false }),
    project: () => Effect.succeed({ restricted: false }),
    fence: () => Effect.succeed(sql`SELECT 1 AS unbanned`),
    unbanned: () => Effect.succeed(sql`1`),
  });
  const runtime = ManagedRuntime.make(Layer.mergeAll(d1(db), webCrypto, clock.layer, objects, restrictions, Layer.provide(IntakeHealthLive, d1(db))));
  return { mf, db, runtime };
};

const clock = settableClock(0);
type Site = Awaited<ReturnType<typeof boot>>;
type Services = ManagedRuntime.ManagedRuntime.Services<Site["runtime"]>;
type Reply = Licensing["reply"];
type Slot = 1 | 2;

let site: Site | undefined;
let generation = 0;
let millis = 0;
let runs: Record<Slot, string | undefined> = { 1: undefined, 2: undefined };
let reply: Reply = "ReplyNone";

const stamp = () => {
  clock.set(millis);
  return new Date(millis++ * 1000).toISOString();
};

const current = () => {
  if (site === undefined) throw new Error("the site was not booted");
  return site;
};

type Row = Readonly<Record<string, unknown>>;

const row = async (text: string, ...params: ReadonlyArray<SqlValue>): Promise<Row | null> =>
  (await current().db.prepare(text).bind(...params).all()).results[0] ?? null;

const count = (value: unknown): number => typeof value === "number" ? value : 0;

const runIds = (found: ReadonlyArray<Row>): ReadonlyArray<string> =>
  found.flatMap((each) => typeof each.run_id === "string" ? [each.run_id] : []);

const refusedWrite = (error: unknown) =>
  typeof error === "object" && error !== null && "message" in error
  && typeof error.message === "string"
  && (error.message.includes("trace licensing has ended") || error.message.includes("FOREIGN KEY"));

const retired = async () =>
  (await row("SELECT name FROM sqlite_master WHERE type = 'trigger' AND name = 'trace_licensing_settings_retired_insert'")) !== null;

const closed = async () =>
  (await row("SELECT closed_at FROM points_members WHERE github_id = ?", account))?.closed_at != null;

const record = async (slot: Slot): Promise<TraceRecord> => {
  const runId = runs[slot];
  if (runId === undefined) return emptyTrace;
  const run = await row("SELECT state FROM trace_runs WHERE id = ?", runId);
  const licence = await row("SELECT state FROM trace_licences WHERE run_id = ?", runId);
  const last = await row("SELECT kind, reason FROM trace_licence_events WHERE run_id = ? ORDER BY id DESC LIMIT 1", runId);
  return {
    finalized: run?.state === "finalized",
    licence: licence === null ? "LicenceNone" : licence.state === "licensed" ? "LicenceActive" : "LicenceWithdrawn",
    lastEvent: last === null ? "NoLicenceEvent" : last.kind === "granted" ? "GrantedEvent" : last.reason === "program_retired" ? "RetiredEvent" : "WithdrawnEvent",
  };
};

const observe = async (): Promise<Licensing> => ({
  retired: await retired(),
  on: (await row("SELECT enabled FROM trace_licensing_settings WHERE github_id = ?", account))?.enabled === 1,
  closed: await closed(),
  trace1: await record(1),
  trace2: await record(2),
  retirementEvents: count((await row("SELECT COUNT(*) AS n FROM trace_licensing_events WHERE github_id = ? AND kind = 'program_retired'", account))?.n),
  reply,
});

const recordSetting = async (turnedOn: boolean) => {
  if (await retired() || await closed()) return "refused" as const;
  if ((await row("SELECT enabled FROM trace_licensing_settings WHERE github_id = ?", account))?.enabled === Number(turnedOn)) {
    reply = "ReplyRecorded";
    return "accepted" as const;
  }
  const at = stamp();
  try {
    await current().db.prepare(
      "INSERT INTO trace_licensing_settings (github_id, enabled, provider_terms_confirmed, changed_at) VALUES (?, ?, 1, ?)"
      + " ON CONFLICT(github_id) DO UPDATE SET enabled = excluded.enabled, changed_at = excluded.changed_at",
    ).bind(account, turnedOn ? 1 : 0, at).run();
    const licensed = turnedOn ? [] : runIds((await current().db.prepare("SELECT run_id FROM trace_licences WHERE github_id = ? AND state = 'licensed'").bind(account).all()).results);
    const event = await current().db.prepare("INSERT INTO trace_licensing_events (github_id, kind, terms_version, affected_count, at) VALUES (?, ?, ?, ?, ?)")
      .bind(account, turnedOn ? "enabled" : "disabled", terms, licensed.length, at).run();
    for (const runId of licensed) {
      await current().db.prepare("UPDATE trace_licences SET state = 'withdrawn', updated_at = ? WHERE run_id = ?").bind(at, runId).run();
      await current().db.prepare("INSERT INTO trace_licence_events (run_id, github_id, kind, reason, account_event_id, at) VALUES (?, ?, 'withdrawn', 'setting_off', ?, ?)")
        .bind(runId, account, event.meta.last_row_id, at).run();
    }
  } catch (error) {
    if (refusedWrite(error)) return "refused" as const;
    throw error;
  }
  reply = "ReplyRecorded";
  return "accepted" as const;
};

const recordGrant = async (slot: Slot) => {
  const runId = runs[slot];
  if (runId === undefined || await closed()) return "refused" as const;
  if (await row("SELECT run_id FROM trace_licences WHERE run_id = ? AND state = 'licensed'", runId)) return "refused" as const;
  const at = stamp();
  try {
    const consent = "(SELECT enabled FROM trace_licensing_settings WHERE github_id = ?) = 1";
    const upsert = await current().db.prepare(
      "INSERT INTO trace_licences (run_id, github_id, state, basis, updated_at) SELECT ?, ?, 'licensed', 'upload', ? WHERE " + consent
      + " ON CONFLICT(run_id) DO UPDATE SET state = 'licensed', basis = 'upload', updated_at = excluded.updated_at WHERE " + consent,
    ).bind(runId, account, at, account, account).run();
    if (upsert.meta.changes !== 1) return "refused" as const;
    await current().db.prepare("INSERT INTO trace_licence_events (run_id, github_id, kind, reason, at) VALUES (?, ?, 'granted', 'upload', ?)").bind(runId, account, at).run();
  } catch (error) {
    if (refusedWrite(error)) return "refused" as const;
    throw error;
  }
  reply = "ReplyRecorded";
  return "accepted" as const;
};

const retire = async () => {
  if (await retired()) return "refused" as const;
  const previous = current();
  await applyMigrations(previous.mf, later);
  reply = "ReplyRecorded";
  return "accepted" as const;
};

const finalizeSlot = async (slot: Slot) => {
  const key = `licence-${generation}-${slot}`;
  const bytes = new TextEncoder().encode(key);
  const digest = sha256(key);
  const capability = `capability:${key}`;
  let runId: string | undefined;
  let puts: Settled["state"]["puts"] = [];
  const located = (): RunLocator => {
    if (runId === undefined) throw new Error("the run was not created");
    return { runId };
  };
  const step = async (sent: Effect.Effect<Settled, unknown, Services>) => {
    stamp();
    const exit = await current().runtime.runPromiseExit(sent);
    if (Exit.isFailure(exit)) {
      const error = Cause.squash(exit.cause);
      if (typeof error === "object" && error !== null && "_tag" in error && error._tag === "Rejected") return false;
      throw error;
    }
    puts = exit.value.state.puts;
    if (exit.value.run !== undefined) runId = exit.value.run.id;
    return true;
  };
  const steps = [
    () => createRun({
      run: { owner: account, createKey: key },
      owner: account,
      login,
      key,
      request: { clientRunId: key, projectId: "p1", repository: "slopdotcash/example", policyRevision: "1", provider: "zai", model: "glm", client: "pi", clientVersion: "1" },
    }),
    () => createIntent({ run: located(), by: actor, key: capability, digest, byteCount: bytes.length, contentType: "application/x-ndjson", tokenHash: sha256(capability) }),
    () => beginPut({ run: located(), key: capability, digest, byteCount: bytes.length, contentType: "application/x-ndjson", puts }),
    () => writeBytes({ run: located(), by: serverRuntime, key: capability, bytes, puts }),
    () => attachPut({ run: located(), key: capability, puts }),
    () => finalize({ run: located(), by: actor, key: `finalize-${key}` }),
  ];
  for (const make of steps) if (!(await step(make()))) return "refused" as const;
  reply = "ReplyNone";
  runs = { ...runs, [slot]: runId };
  return "accepted" as const;
};

const requestLicensing = async () => {
  if (!(await retired())) return "refused" as const;
  reply = "ReplyRetired";
  return "accepted" as const;
};

const close = async () => {
  if (!(await retired())) return "refused" as const;
  const at = stamp();
  try {
    const result = await current().db.prepare("UPDATE points_members SET closed_at = ? WHERE github_id = ? AND closed_at IS NULL").bind(at, account).run();
    if (result.meta.changes !== 1) return "refused" as const;
  } catch (error) {
    if (refusedWrite(error)) return "refused" as const;
    throw error;
  }
  reply = "ReplyNone";
  return "accepted" as const;
};

const dispatch = async (event: Event): Promise<"accepted" | "refused"> => {
  switch (event.type) {
    case "recordEarlierSetting": return recordSetting(event.turnedOn);
    case "recordEarlierGrant": return recordGrant(event.slot as Slot);
    case "retire": return retire();
    case "finalize": return finalizeSlot(event.slot as Slot);
    case "requestLicensing": return requestLicensing();
    case "close": return close();
    default: {
      const _exhaustive: never = event;
      return _exhaustive;
    }
  }
};

const dispose = async () => {
  const previous = site;
  site = undefined;
  if (previous === undefined) return;
  await previous.runtime.dispose();
  await previous.mf.dispose();
};

export const driver: Driver & AsyncDisposable = {
  reset: async () => {
    await dispose();
    generation++;
    millis = 0;
    runs = { 1: undefined, 2: undefined };
    reply = "ReplyNone";
    site = await boot(earlier);
    await site.db.prepare("INSERT INTO private_intake_status (singleton, enabled, verified_at) VALUES (1, 1, ?)").bind(stamp()).run();
    await site.db.prepare("INSERT INTO points_members (actor_id, github_id, login, joined_at, public) VALUES (?, ?, ?, ?, 0)")
      .bind(`actor-${account}`, account, login, stamp()).run();
  },
  dispatch: (_key, event) => dispatch(event),
  observe,
  [Symbol.asyncDispose]: dispose,
};

export const options: Options = { keys: [account], walks: 10, steps: 8 };
