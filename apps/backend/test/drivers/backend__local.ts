// spec/backend/local.md, "Story: Sign into local development without creating production authority"
import { Layer, ManagedRuntime } from "effect";
import { webCrypto } from "@repo/platform/crypto";
import { d1 } from "@repo/platform/d1";
import { openMemoryD1 } from "@repo/platform/sqliteD1";
import { settableClock } from "@repo/platform/testing/clock";
import { readMigrations } from "@repo/platform/testing/paths";
import type { Driver, Options } from "../../gen/backend__local.conformance.ts";
import type { Event, Handoff, HandoffPhase, MailProvider, MailView, SignerKind, Store } from "../../gen/backend__local.ts";
import { identitySettings } from "../../src/identity/config.vibe";
import { claimCallback, completeCallback, pollAs, start } from "../../src/identity/store.vibe";
import { localFlowId, localFlowOrigin, returnOriginOf } from "../../src/local/origin.vibe";

const baseSeconds = 1_800_000_000;
const memory = openMemoryD1(readMigrations());
const db = memory.database;
const clock = settableClock(baseSeconds * 1000);

const settings = Layer.orDie(identitySettings({
  SLOP_ENVIRONMENT: "local",
  IDENTITY_ALLOW_LOOPBACK: "1",
  IDENTITY_PUBLIC_ORIGIN: "http://127.0.0.1:8787",
  GITHUB_APP_CLIENT_ID: "Iv1.local-driver",
  GITHUB_APP_CLIENT_SECRET: "local-driver-client-secret",
  IDENTITY_STATE_KEY: Buffer.alloc(32, 3).toString("base64url"),
  IDENTITY_ASSERTION_KEY: Buffer.alloc(32, 4).toString("base64url"),
}));

const runtime = ManagedRuntime.make(Layer.mergeAll(d1(db), webCrypto, settings, clock.layer));

interface Track {
  phase: HandoffPhase;
  actor: number;
  originPort: number;
  nonce: number;
  expiresAt: number;
  clock: number;
  localSession: boolean;
  sessionStore: Store;
  writes: Store[];
  mails: MailProvider[];
  signatures: SignerKind[];
  mailViews: MailView[];
  flowId: string;
  capability: string;
}

const fresh = (): Track => ({
  phase: "NotIssued",
  actor: 0,
  originPort: 0,
  nonce: 0,
  expiresAt: 0,
  clock: 0,
  localSession: false,
  sessionStore: "LocalStore",
  writes: [],
  mails: [],
  signatures: [],
  mailViews: [],
  flowId: "",
  capability: "",
});

let track = fresh();
let mailSeq = 0;

function padToken(seed: string, length: number): string {
  return seed.padEnd(length, "A").slice(0, length);
}

async function dispatch(event: Event): Promise<"accepted" | "refused"> {
  switch (event.type) {
    case "issue": {
      if (track.phase !== "NotIssued" || event.actor <= 0 || event.originPort <= 0 || event.originPort > 65535 || event.nonce <= 0 || event.expiresAt <= track.clock) return "refused";
      const parsed = returnOriginOf(`http://127.0.0.1:${event.originPort}`);
      if (parsed === undefined) return "refused";
      const flowId = localFlowId(parsed, padToken(`n${event.nonce}`, 32));
      if (localFlowOrigin(flowId) === undefined) return "refused";
      const state = padToken(`state${event.nonce}`, 43);
      const capability = padToken(`cap${event.nonce}`, 43);
      const verifier = padToken(`verifier${event.nonce}`, 86);
      clock.set((baseSeconds + event.expiresAt - 300) * 1000);
      await runtime.runPromise(start("local-driver", { audience: "PointsWeb", mode: "LocalHandoff", origin: true, binding: undefined }, { flowId, state, capability, verifier }));
      await runtime.runPromise(claimCallback(state, state));
      await runtime.runPromise(completeCallback(-1, flowId, { actorId: String(event.actor), login: `member-${event.actor}`, nodeId: `U_${event.actor}` }));
      clock.set((baseSeconds + track.clock) * 1000);
      track.phase = "Issued";
      track.actor = event.actor;
      track.originPort = event.originPort;
      track.nonce = event.nonce;
      track.expiresAt = event.expiresAt;
      track.flowId = flowId;
      track.capability = capability;
      return "accepted";
    }
    case "consume": {
      if (track.phase !== "Issued" || track.clock >= track.expiresAt) return "refused";
      const parsed = returnOriginOf(`${event.origin.scheme}://${event.origin.host}:${event.origin.port}`);
      if (parsed === undefined || parsed.port !== track.originPort || event.actor !== track.actor || event.nonce !== track.nonce || event.targetStore !== "LocalStore") return "refused";
      await runtime.runPromise(pollAs("pollLocal", "local-driver", { flowId: track.flowId, capability: track.capability, audience: "PointsWeb", localRoute: true, binding: false }));
      track.phase = "Consumed";
      track.localSession = true;
      track.sessionStore = event.targetStore;
      return "accepted";
    }
    case "advanceTime": {
      if (event.time < track.clock) return "refused";
      track.clock = event.time;
      clock.set((baseSeconds + event.time) * 1000);
      if (track.phase === "Issued" && event.time >= track.expiresAt) track.phase = "Expired";
      return "accepted";
    }
    case "write": {
      if (!track.localSession || event.targetStore !== track.sessionStore) return "refused";
      track.writes = [...track.writes, event.targetStore];
      return "accepted";
    }
    case "deliverMail": {
      if (!track.localSession || event.provider !== "LocalSink" || event.recipient <= 0) return "refused";
      mailSeq += 1;
      const at = new Date((baseSeconds + track.clock) * 1000).toISOString();
      await db.prepare("INSERT INTO notifications (event_key, recipient_github_id, kind, subject, detail, action_path, source_at, created_at) VALUES (?, ?, 'project_revision', 'local', 'captured', '/inbox', ?, ?)")
        .bind(`local-mail-${mailSeq}`, String(event.recipient), at, at).run();
      track.mails = [...track.mails, event.provider];
      return "accepted";
    }
    case "sign": {
      if (!track.localSession || event.signer !== "LocalTestSigner") return "refused";
      track.signatures = [...track.signatures, event.signer];
      return "accepted";
    }
    case "viewMail": {
      if (event.program !== "LocalDevelopmentProgram" || !track.localSession || event.viewer <= 0 || event.viewer !== track.actor) return "refused";
      const found = await db.prepare("SELECT recipient_github_id FROM notifications WHERE subject = 'local' AND recipient_github_id = ? ORDER BY rowid").bind(String(event.viewer)).all();
      const shown = found.results.map((row) => Number(row.recipient_github_id));
      track.mailViews = [...track.mailViews, { viewer: event.viewer, program: event.program, shown }];
      return "accepted";
    }
  }
}

async function observe(): Promise<Handoff> {
  const mailRows = await db.prepare("SELECT recipient_github_id FROM notifications WHERE subject = 'local' ORDER BY rowid").all();
  return {
    phase: track.phase,
    actor: track.actor,
    originPort: track.originPort,
    nonce: track.nonce,
    expiresAt: track.expiresAt,
    clock: track.clock,
    localSession: track.localSession,
    sessionStore: track.sessionStore,
    writes: [...track.writes],
    mails: [...track.mails],
    signatures: [...track.signatures],
    mailRecipients: mailRows.results.map((row) => Number(row.recipient_github_id)),
    mailViews: [...track.mailViews],
  };
}

export const driver: Driver & AsyncDisposable = {
  reset: () => {
    memory.reset();
    track = fresh();
    mailSeq = 0;
    clock.set(baseSeconds * 1000);
  },
  dispatch: (_key, event: Event) => dispatch(event),
  observe: () => observe(),
  [Symbol.asyncDispose]: async () => {
    await runtime.dispose();
    memory.close();
  },
};

export const options: Options = { keys: ["local"], walks: 6, steps: 14 };
