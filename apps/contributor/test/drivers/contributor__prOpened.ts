// spec/contributor/prOpened.md, "Only the signed-in author of the exact pull request registers its run"; spec/contributor/prOpened.md, "Participation needs the member's own run with an event for the exact pull request"
import { createHash } from "node:crypto";
import { Cause, Effect, Exit, Layer, ManagedRuntime } from "effect";
import { webCrypto } from "@repo/platform/crypto";
import { d1, sql } from "@repo/platform/d1";
import { database, migrate, startWorker, storage } from "@repo/platform/testing";
import { settableClock } from "@repo/platform/testing/clock";
import { migrationsDir } from "@repo/platform/testing/paths";
import { type ProjectView, Registry, Restrictions } from "@repo/ports/backend";
import { RunEvidence } from "@repo/ports/contributor";
import { IntakeHealthLive } from "@repo/operations/live";
import type { Driver, Options } from "../../gen/contributor__prOpened.conformance.ts";
import type { Event, OpenedReply, OpenedRun } from "../../gen/contributor__prOpened.ts";
import { traceObjects } from "../../src/traces/objects.vibe";
import { RunEvidenceLive } from "../../src/traces/runEvidence.vibe";
import { appendEvent, attachPut, beginPut, createIntent, createRun, finalize, inspect, writeBytes } from "../../src/traces/store.vibe";

const serverRuntime = -1;
const policyRevision = "a".repeat(40);
const mf = startWorker({ d1: { SLOP_DB: "pr-opened-conformance" }, r2: ["PRIVATE_TRACES"] });
const failed = (await migrate(mf, "SLOP_DB", migrationsDir)).find((applied) => applied.error !== undefined);
if (failed !== undefined) throw new Error(`migration ${failed.file} failed: ${failed.error}`);
const db = await database(mf, "SLOP_DB");
const r2 = await storage(mf, "PRIVATE_TRACES");
const clock = settableClock(100_000);

const hex = (data: string | Uint8Array) => createHash("sha256").update(data).digest("hex");
const iso = (seconds: number) => new Date(seconds * 1000).toISOString();

interface World {
  readonly actors: Map<number, number>;
  readonly reverseActors: Map<string, number>;
  runId: string | undefined;
  serverRunLabel: string;
  prNode: string;
  reply: OpenedReply;
  repository: string;
  project: number;
}

let generation = 0;
let nextActor = 8_000_000;
const fresh = (): World => ({
  actors: new Map(),
  reverseActors: new Map(),
  runId: undefined,
  serverRunLabel: "",
  prNode: "",
  reply: "NoReply",
  repository: "",
  project: 0,
});
let world = fresh();

const projectView = (projectId: string): ProjectView | undefined => {
  if (world.project <= 0 || projectId !== `p${world.project}` || world.repository === "") return undefined;
  return {
    id: projectId,
    name: projectId,
    description: "",
    status: "active",
    listingStatus: "listed",
    repositories: [{ id: "1", fullName: world.repository, integrationBranch: "main", aliases: [] }],
  } as unknown as ProjectView;
};

const registry = Layer.succeed(Registry, {
  project: (projectId: string) => Effect.succeed(projectView(projectId)),
  listed: () => Effect.succeed([]),
  byRepository: () => Effect.succeed(undefined),
  byRepositoryId: () => Effect.succeed(undefined),
} as unknown as Registry.Shape);

const restrictions = Layer.succeed(Restrictions, {
  account: () => Effect.succeed({ banned: false }),
  project: () => Effect.succeed({ restricted: false }),
  fence: () => Effect.succeed(sql`SELECT 1 AS unbanned`),
  unbanned: () => Effect.succeed(sql`1`),
});

const dbLayer = d1(db);
const objectsLayer = traceObjects(r2).pipe(Layer.provide(webCrypto));
const evidenceLayer = RunEvidenceLive.pipe(Layer.provide(Layer.merge(dbLayer, registry)));
const runtime = ManagedRuntime.make(Layer.mergeAll(dbLayer, webCrypto, clock.layer, objectsLayer, restrictions, Layer.provide(IntakeHealthLive, dbLayer), evidenceLayer));

const actorOf = (model: number): number => {
  if (model <= 0) return model;
  const known = world.actors.get(model);
  if (known !== undefined) return known;
  const made = nextActor++;
  world.actors.set(model, made);
  world.reverseActors.set(String(made), model);
  return made;
};

const rejected = (error: unknown) => typeof error === "object" && error !== null && "_tag" in error && error._tag === "Rejected";

async function observeRun(): Promise<OpenedRun> {
  if (world.runId === undefined) {
    return { actor: 0, project: 0, repository: "", prNode: "", serverRun: "", finalized: false, events: [], reply: world.reply };
  }
  const loaded = await runtime.runPromise(inspect({ run: { runId: world.runId }, owner: String(actorOf(world.reverseActors.get(String(actorOf(1))) ?? 1)), digests: [], puts: [] }));
  const row = loaded.rows.run;
  if (row === undefined) {
    return { actor: 0, project: 0, repository: "", prNode: "", serverRun: "", finalized: false, events: [], reply: world.reply };
  }
  const actor = world.reverseActors.get(row.github_user_id) ?? 0;
  const events = loaded.rows.events
    .filter((entry) => entry.kind === "pull_request_opened")
    .map((entry) => Math.floor(Date.parse(entry.occurred_at) / 1000));
  const project = Number(row.project_id.slice(1));
  const evidence = await runtime.runPromise(Effect.flatMap(RunEvidence, (service) => service.prOpened({
    repositoryId: "1",
    repositoryFullName: row.repository,
    projectId: row.project_id,
    pullRequestNodeId: world.prNode,
    authorGithubId: row.github_user_id,
  })));
  const otherEvidence = await runtime.runPromise(Effect.flatMap(RunEvidence, (service) => service.prOpened({
    repositoryId: "1",
    repositoryFullName: row.repository,
    projectId: row.project_id,
    pullRequestNodeId: world.prNode,
    authorGithubId: String(actorOf(actor === 1 ? 2 : 1)),
  })));
  if (evidence !== (events.length > 0)) throw new Error(`RunEvidence.prOpened disagreed with recorded events (${String(evidence)})`);
  if (otherEvidence) throw new Error("RunEvidence.prOpened granted participation to another actor");
  return {
    actor,
    project,
    repository: row.repository,
    prNode: world.prNode,
    serverRun: world.serverRunLabel,
    finalized: row.state === "finalized",
    events,
    reply: world.reply,
  };
}

async function dispatchEvent(event: Event, by: number): Promise<"accepted" | "refused"> {
  const current = await observeRun();
  switch (event.type) {
    case "register": {
      const registered = current.serverRun !== "";
      const same = current.actor === by && current.project === event.project && current.repository === event.repository && current.prNode === event.prNode && current.serverRun === event.serverRun;
      if (!(by > 0 && event.prAuthor === by && event.project > 0 && event.repository !== "" && event.prNode !== "" && event.serverRun !== "" && (!registered || same))) {
        return "refused";
      }
      const sender = actorOf(by);
      const createKey = `pr-opened-${generation}-${event.serverRun}-${event.prNode}`;
      const exit = await runtime.runPromiseExit(createRun({
        run: world.runId === undefined ? { owner: String(sender), createKey } : { runId: world.runId },
        owner: String(sender),
        login: `author-${sender}`,
        key: createKey,
        request: {
          clientRunId: `pr_opened_${event.prNode}`,
          projectId: `p${event.project}`,
          repository: event.repository,
          policyRevision,
          provider: "anthropic",
          model: "claude-opus-4-5",
          client: "claude-code",
          clientVersion: "1.0.0",
        },
      }));
      if (Exit.isFailure(exit)) {
        const error = Cause.squash(exit.cause);
        if (rejected(error)) return "refused";
        throw error;
      }
      const outcome = exit.value;
      if (outcome.run !== undefined) world.runId = outcome.run.id;
      world.serverRunLabel = event.serverRun;
      world.prNode = event.prNode;
      world.repository = event.repository;
      world.project = event.project;
      world.reply = outcome.state.reply === "ReplyExisting" ? "ReplyExisting" : "ReplyCreated";
      return "accepted";
    }
    case "record": {
      if (world.runId === undefined || current.finalized || by !== current.actor || event.prNode !== current.prNode || event.at <= 0) {
        return "refused";
      }
      const key = hex(`${generation}:${world.runId}:${event.prNode}:${event.at}`);
      const exit = await runtime.runPromiseExit(appendEvent({
        run: { runId: world.runId },
        by: actorOf(by),
        key,
        kind: "pull_request_opened",
        source: "agent",
        occurredAt: iso(event.at),
        githubObject: event.prNode,
        githubUrl: `https://github.com/${current.repository}/pull/1`,
        headSha: undefined,
      }));
      if (Exit.isFailure(exit)) {
        const error = Cause.squash(exit.cause);
        if (rejected(error)) return "refused";
        throw error;
      }
      world.reply = exit.value.state.reply === "ReplyExisting" ? "ReplyExisting" : "ReplyCreated";
      return "accepted";
    }
    case "observeFinalized": {
      if (by !== serverRuntime || world.runId === undefined || current.finalized) return "refused";
      const owner = actorOf(current.actor);
      const bytes = new TextEncoder().encode(`{"run":"${world.runId}"}\n`);
      const digest = hex(bytes);
      const intentKey = `finalize-intent-${generation}-${world.runId}`;
      const intent = await runtime.runPromise(createIntent({
        run: { runId: world.runId },
        by: owner,
        key: intentKey,
        digest,
        byteCount: bytes.length,
        contentType: "application/x-ndjson",
        tokenHash: hex(`cap:${intentKey}`),
      }));
      if (intent.state.reply !== "ReplyCreated" && intent.state.reply !== "ReplyExisting" && intent.state.reply !== "ReplyRenewed") {
        throw new Error(`finalize setup intent failed with ${intent.state.reply}`);
      }
      const begun = await runtime.runPromise(beginPut({ run: { runId: world.runId }, key: intentKey, digest, byteCount: bytes.length, contentType: "application/x-ndjson", puts: [] }));
      if (begun.put === undefined) throw new Error(`finalize setup beginPut failed with ${begun.state.reply}`);
      const written = await runtime.runPromise(writeBytes({ run: { runId: world.runId }, by: serverRuntime, key: intentKey, bytes, puts: [begun.put] }));
      const attached = await runtime.runPromise(attachPut({ run: { runId: world.runId }, key: intentKey, puts: written.state.puts }));
      if (attached.state.reply !== "ReplyCreated") throw new Error(`finalize setup attachPut failed with ${attached.state.reply}`);
      const done = await runtime.runPromise(finalize({ run: { runId: world.runId }, by: owner, key: `finalize-run-${generation}-${world.runId}` }));
      if (done.state.reply !== "ReplyCreated" && done.state.reply !== "ReplyExisting") {
        throw new Error(`finalize failed with ${done.state.reply}`);
      }
      world.reply = "NoReply";
      return "accepted";
    }
    case "refuse": {
      const canRecord = current.serverRun !== "" && !current.finalized && by === current.actor && event.prNode === current.prNode && event.at > 0;
      if (world.runId === undefined || event.at <= 0 || canRecord) return "refused";
      if (current.finalized || by !== current.actor) {
        const probeKey = hex(`refuse:${generation}:${world.runId}:${by}:${event.prNode}:${event.at}:${Math.random()}`);
        const probe = await runtime.runPromise(appendEvent({
          run: { runId: world.runId },
          by: actorOf(by),
          key: probeKey,
          kind: "pull_request_opened",
          source: "agent",
          occurredAt: iso(event.at),
          githubObject: event.prNode,
          githubUrl: `https://github.com/${current.repository}/pull/1`,
          headSha: undefined,
        }));
        if (probe.state.reply === "ReplyCreated" || probe.state.reply === "ReplyExisting") {
          throw new Error(`appendEvent unexpectedly accepted a refused event: ${probe.state.reply}`);
        }
      }
      world.reply = current.finalized ? "RefusedFinalized" : by !== current.actor ? "RefusedOtherActor" : "RefusedMismatch";
      return "accepted";
    }
  }
}

export const driver: Driver & AsyncDisposable = {
  reset: async () => {
    generation++;
    world = fresh();
    clock.set(100_000);
    await db.prepare("INSERT INTO private_intake_status (singleton, enabled, verified_at) VALUES (1, 1, ?) ON CONFLICT(singleton) DO UPDATE SET enabled = excluded.enabled, verified_at = excluded.verified_at")
      .bind(iso(100)).run();
  },
  dispatch: (_key, event, by) => dispatchEvent(event, Number(by)),
  observe: () => observeRun(),
  [Symbol.asyncDispose]: async () => {
    await runtime.dispose();
    await mf.dispose();
  },
};

export const options: Options = { keys: ["opened"], walks: 8, steps: 14 };
