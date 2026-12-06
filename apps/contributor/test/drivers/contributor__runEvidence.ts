// spec/contributor/runEvidence.md, "The same local run resumes its own server record and bounded exact upload"; spec/contributor/runEvidence.md, "A retained digest can be finalized again while changed local bytes fail"
import { createHash } from "node:crypto";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { Driver, Options } from "../../gen/contributor__runEvidence.conformance.ts";
import type { Event, LocalPhase, TraceRun } from "../../gen/contributor__runEvidence.ts";
import type { MediaType, ServerStage, Snapshot } from "../../gen/contributor__evidence.ts";
import type { LocalReceipt } from "../../gen/contributor__localReceipt.ts";
import type { Observation } from "../../gen/operations__intakeHealth.ts";
import { scriptRoot } from "../support/scripts/fixture.ts";

interface RunState {
  readonly runId: string;
  readonly projectId: string;
  readonly repositoryId: string;
  readonly revision: string;
  readonly provider: string;
  readonly model: string;
  readonly client: string;
}

interface Client {
  uploadPrivateTrace(state: RunState, trajectoryPath: string, clientVersion: string, options: Readonly<Record<string, unknown>>): Promise<unknown>;
}

type Pause = "create" | "confirm" | "upload" | "finalize";

interface Paused {
  readonly kind: Pause;
  readonly body: Readonly<Record<string, unknown>>;
  answer(response: Response): void;
  drop(): void;
}

type Progress = { readonly kind: "paused"; readonly paused: Paused } | { readonly kind: "ended"; readonly ok: boolean };

interface Attempt {
  readonly state: RunState;
  readonly intake: Observation;
  readonly checkedAt: number;
}

interface Held {
  readonly serverRun: string;
  readonly stage: ServerStage;
  readonly digest: string;
}

const { root, scripts } = scriptRoot("run-evidence-driver", "slop-test/widget", ["run-receipt.mjs"]);
const client = (await import(pathToFileURL(join(scripts, "run-receipt.mjs")).href)) as Client;
const authority = "https://api.slop.cash";
const contributorClient = 1;
const slopServer = -2;
const runId = "run_01KQ0000000000000000000000";
const record = join(root, "server-run.json");
const fileOf: Readonly<Record<MediaType, string>> = { NdjsonText: join(root, "trace.ndjson"), PlainText: join(root, "trace.txt") };
const stageNames: Readonly<Record<ServerStage, string>> = { NoServerRun: "no_server_run", AwaitingTrace: "awaiting_trace", TraceUploaded: "trace_uploaded", TraceFinalized: "finalized" };
const stageOf: Readonly<Record<string, ServerStage>> = { awaiting_trace: "AwaitingTrace", trace_uploaded: "TraceUploaded", finalized: "TraceFinalized" };
const phaseOf: Readonly<Record<Pause, LocalPhase>> = { create: "LocalSelected", confirm: "Registered", upload: "Registered", finalize: "LocalStored" };
const shaOf = (digest: string) => createHash("sha256").update(digest).digest("hex");
const later = () => new Date(Date.now() + 60_000).toISOString();
const nobody: Held = { serverRun: "", stage: "NoServerRun", digest: "" };

const stateOf = (local: LocalReceipt): RunState => ({
  runId: local.started && local.active ? runId : "",
  projectId: "slop-test",
  repositoryId: "slop-test/widget",
  revision: local.installed.template,
  provider: local.declared.provider,
  model: local.declared.model,
  client: local.declared.client,
});

let held: Held = nobody;
let serving: Held = nobody;
let attempt: Attempt | undefined;
let paused: Paused | undefined;
let ended: "ok" | "stopped" | undefined;
let signal = Promise.withResolvers<Progress>();

const report = (progress: Progress) => {
  paused = progress.kind === "paused" ? progress.paused : undefined;
  signal.resolve(progress);
};

const advance = async () => {
  const progress = await signal.promise;
  signal = Promise.withResolvers<Progress>();
  return progress;
};

const pause = (kind: Pause, body: Readonly<Record<string, unknown>>) => new Promise<Response>((resolve, reject) => {
  report({ kind: "paused", paused: { kind, body, answer: resolve, drop: () => reject(new TypeError("fetch failed")) } });
});

const bodyOf = (init: RequestInit | undefined): Readonly<Record<string, unknown>> => typeof init?.body === "string" ? JSON.parse(init.body) as Record<string, unknown> : {};

const intakeAnswer = (current: Attempt) => current.intake.tag === "NoObservation"
  ? Response.json({ error: "unavailable" }, { status: 503 })
  : Response.json({ enabled: current.intake.enabled, source: "github-public-status", verifiedAt: new Date(Date.now() - (current.checkedAt - current.intake.verifiedAt)).toISOString() });

const intentAnswer = (body: Readonly<Record<string, unknown>>) => Response.json({
  contentType: body.contentType, expiresAt: later(), serverRunId: serving.serverRun, sha256: body.sha256, sizeBytes: body.sizeBytes, uploadUrl: `${authority}/trace-upload/${serving.serverRun}`,
});

const fetchFor = (current: Attempt) => (input: string, init?: RequestInit): Promise<Response> => {
  const url = new URL(input);
  const body = bodyOf(init);
  if (url.origin !== authority) return Promise.reject(new TypeError(`unexpected origin ${url.origin}`));
  if (url.pathname === "/api/v1/private-request-intake") return Promise.resolve(intakeAnswer(current));
  if (url.pathname === "/api/v1/auth/session") return Promise.resolve(Response.json({ expiresAt: later(), token: "run-evidence-driver-bearer-token", tokenType: "Bearer" }));
  if (url.pathname === "/api/v1/runs") return pause("create", body);
  if (url.pathname.endsWith("/trace-intents")) return serving.stage === "AwaitingTrace" ? Promise.resolve(intentAnswer(body)) : pause("confirm", body);
  if (url.pathname.startsWith("/trace-upload/")) return pause("upload", body);
  if (url.pathname.endsWith("/finalize")) return pause("finalize", body);
  return Promise.reject(new TypeError(`unexpected request ${url.pathname}`));
};

const start = async (current: Attempt, path: string) => {
  signal = Promise.withResolvers<Progress>();
  client.uploadPrivateTrace(current.state, path, "1.0.0", {
    fetchImpl: fetchFor(current),
    assertionProvider: () => Promise.resolve(`slop_assert_v1_${"driver_only_".repeat(3)}`),
    disclosure: () => undefined,
    termsVersion: "private-trace-v4",
    confirmAttached: true,
    serverRunRecord: record,
  }).then(() => report({ kind: "ended", ok: true }), () => report({ kind: "ended", ok: false }));
  return await advance();
};

const selectedPath = () => Object.values(fileOf).find((path) => existsSync(path));

const createAnswer = (reply: Held) => Response.json({ clientRunId: runId, serverRunId: reply.serverRun, state: stageNames[reply.stage] });

const resume = async (target: Pause) => {
  const path = selectedPath();
  if (attempt === undefined || path === undefined) throw new Error("no attempt to resume");
  serving = held;
  let progress = await start(attempt, path);
  while (progress.kind === "paused" && progress.paused.kind !== target) {
    progress.paused.answer(progress.paused.kind === "create" ? createAnswer(held) : intentAnswer(progress.paused.body));
    progress = await advance();
  }
  if (progress.kind !== "paused") throw new Error(`the client did not resume to ${target}`);
};

const refusedAt = async (target: Pause) => {
  await resume(target);
  return "refused" as const;
};

const selectTrace = async (snapshot: Snapshot, current: Attempt) => {
  if (snapshot.digest.length !== snapshot.size) throw new Error("the driver writes each snapshot's digest as its bytes");
  const previous = selectedPath();
  const previousBytes = previous === undefined ? undefined : readFileSync(previous);
  if (previous !== undefined) rmSync(previous);
  const path = fileOf[snapshot.media];
  writeFileSync(path, snapshot.digest);
  serving = held;
  const progress = await start(current, path);
  if (progress.kind === "paused" && progress.paused.kind === "create") {
    attempt = current;
    ended = undefined;
    return "accepted" as const;
  }
  if (progress.kind === "paused") throw new Error(`the client paused at ${progress.paused.kind} before creating its run`);
  rmSync(path);
  if (previous !== undefined && previousBytes !== undefined) writeFileSync(previous, previousBytes);
  return "refused" as const;
};

const send = async (event: Event, by: unknown) => {
  const fromClient = by === contributorClient;
  const fromServer = by === slopServer;
  switch (event.type) {
    case "selectTrace":
      if (!fromClient || paused !== undefined) return "refused" as const;
      return await selectTrace(event.snapshot, { state: stateOf(event.local), intake: event.intake, checkedAt: event.checkedAt });
    case "register": {
      if (!fromServer || paused?.kind !== "create") return "refused" as const;
      const offered: Held = { serverRun: event.runReply.serverRun, stage: event.runReply.stage, digest: held.digest === "" ? event.runReply.storedDigest : held.digest };
      serving = offered;
      paused.answer(createAnswer(offered));
      const progress = await advance();
      if (progress.kind === "ended") return await refusedAt("create");
      held = offered;
      return "accepted" as const;
    }
    case "store": {
      if (!fromServer || paused?.kind !== "upload") return "refused" as const;
      const reply = event.uploadReply;
      const size = readFileSync(selectedPath() ?? "").length;
      paused.answer(Response.json({ clientRunId: runId, serverRunId: reply.serverRun, sizeBytes: size, state: stageNames[reply.stage], traceObjectId: `sha256:${shaOf(reply.digest)}`, traceSha256: shaOf(reply.digest) }));
      const progress = await advance();
      if (progress.kind === "ended") return await refusedAt("upload");
      held = { ...held, stage: "TraceUploaded", digest: reply.digest };
      return "accepted" as const;
    }
    case "reuse": {
      if (!fromClient || paused?.kind !== "confirm" || paused.body.sha256 !== shaOf(held.digest)) return "refused" as const;
      paused.answer(intentAnswer(paused.body));
      const progress = await advance();
      if (progress.kind === "ended") throw new Error("the client stopped after the server confirmed the object it holds");
      return "accepted" as const;
    }
    case "refuseDifferentSelection": {
      if (!fromClient || paused?.kind !== "confirm" || paused.body.sha256 === shaOf(held.digest)) return "refused" as const;
      paused.answer(Response.json({ error: "trace_conflict" }, { status: 409 }));
      const progress = await advance();
      if (progress.kind !== "ended" || progress.ok) throw new Error("the client went on after the server refused a different object");
      ended = "stopped";
      return "accepted" as const;
    }
    case "finalize": {
      if (!fromServer || paused?.kind !== "finalize") return "refused" as const;
      const reply = event.finalizeReply;
      paused.answer(Response.json({ clientRunId: runId, serverRunId: reply.serverRun, state: stageNames[reply.stage], traceObjectId: `sha256:${shaOf(reply.digest)}`, traceSha256: shaOf(reply.digest) }));
      const progress = await advance();
      if (progress.kind === "paused") throw new Error(`the client paused at ${progress.paused.kind} after finalization`);
      if (!progress.ok) return await refusedAt("finalize");
      held = { ...held, stage: "TraceFinalized" };
      ended = "ok";
      return "accepted" as const;
    }
    case "stopAttempt": {
      if (!fromClient) return "refused" as const;
      if (paused === undefined) {
        if (ended !== "ok") return "refused" as const;
        ended = "stopped";
        return "accepted" as const;
      }
      if (event.reason === "ServerRefused") paused.answer(Response.json({ error: "conflict" }, { status: 409 }));
      else paused.drop();
      const progress = await advance();
      if (progress.kind !== "ended" || progress.ok) throw new Error("the client went on after its attempt stopped");
      ended = "stopped";
      return "accepted" as const;
    }
  }
};

const stopped = async () => {
  if (paused === undefined) return;
  paused.drop();
  while ((await advance()).kind === "paused") paused?.drop();
};

const recordedRun = (): Pick<TraceRun, "serverRun" | "serverStage"> => {
  if (!existsSync(record)) return { serverRun: "", serverStage: "NoServerRun" };
  const value = JSON.parse(readFileSync(record, "utf8")) as { readonly serverRunId: string; readonly stage: string };
  const stage = stageOf[value.stage];
  if (stage === undefined) throw new Error(`the server run record holds stage ${value.stage}`);
  return { serverRun: value.serverRunId, serverStage: stage };
};

type View = Pick<TraceRun, "phase" | "serverRun" | "serverStage"> & { readonly selected: Pick<Snapshot, "digest" | "size" | "media"> };

const selectedView = (): View["selected"] => {
  const path = selectedPath();
  if (path === undefined) return { digest: "", size: 0, media: "PlainText" };
  const bytes = readFileSync(path, "utf8");
  return { digest: bytes, size: Buffer.byteLength(bytes), media: path === fileOf.NdjsonText ? "NdjsonText" : "PlainText" };
};

export const driver: Driver<View> & AsyncDisposable = {
  reset: async () => {
    await stopped();
    for (const path of [record, ...Object.values(fileOf)]) rmSync(path, { force: true });
    held = nobody;
    serving = nobody;
    attempt = undefined;
    ended = undefined;
  },
  dispatch: (_key, event, by) => send(event, by),
  observe: (): View => ({
    phase: paused === undefined ? (ended === "ok" ? "Confirmed" : "LocalIdle") : phaseOf[paused.kind],
    ...recordedRun(),
    selected: selectedView(),
  }),
  [Symbol.asyncDispose]: async () => {
    await stopped();
    rmSync(root, { recursive: true, force: true });
  },
};

export const options: Options<View> = {
  keys: ["run"],
  walks: 200,
  view: (s) => ({ phase: s.phase, serverRun: s.serverRun, serverStage: s.serverStage, selected: { digest: s.selected.digest, size: s.selected.size, media: s.selected.media } }),
};
