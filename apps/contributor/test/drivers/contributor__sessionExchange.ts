// spec/contributor/sessionExchange.md, "A fresh invocation owns its browser handoff and each poll"; spec/contributor/sessionExchange.md, "Assertion consumption survives signing errors and a lost session reply"
import { Layer, ManagedRuntime } from "effect";
import type { Fetcher } from "@repo/platform/bindings";
import { webCrypto } from "@repo/platform/crypto";
import type { Driver, Options } from "../../gen/contributor__sessionExchange.conformance.ts";
import type { CreateAnswer, Event, Exchange, Outcome } from "../../gen/contributor__sessionExchange.ts";
import { validAssertion } from "../../src/runs/validation.ts";
import { claimsTimely, contributorLifetimeSeconds, roleKept, tokenBounded, writerRole } from "../../src/session/bearer.ts";
import { signToken, traceAuth } from "../../src/session/tokens.vibe";

const identityWorker = -1;
const traceApi = -2;
const standingService = -3;
const clockService = -4;
const flowLifetime = 300;
const assertionLifetime = 90;
const bearerLifetime = contributorLifetimeSeconds;
const maxTime = 9_007_199_254_740_000;

const noLookup = { serverId: "", status: "NoRow" as const };
const initialExchange = (): Exchange => ({
  phase: "Idle",
  now: 0,
  attempt: 0,
  flowExpires: 0,
  assertionIssuedAt: 0,
  assertionExpires: 0,
  bearerIssuedAt: 0,
  bearerExpires: 0,
  initialDelay: 1,
  retryDelay: 1,
  actor: 0,
  key: "",
  flow: "FlowNone",
  poll: "NoPoll",
  displayed: false,
  assertionConsumed: false,
  minted: false,
  role: "NoRole",
  banned: false,
  standingEpoch: 0,
  created: "NoCreate",
  snapshot: noLookup,
  result: "Pending",
});

const dummyIdentity = { fetch: () => Promise.reject(new Error("unused")) } as unknown as Fetcher;
const runtime = ManagedRuntime.make(Layer.mergeAll(
  webCrypto,
  traceAuth({ TRACE_AUTH_SECRET: "trace-auth-secret-session-exchange-driver-01", SLOP_IDENTITY: dummyIdentity }),
));

interface SessionState {
  exchange: Exchange;
  bearerToken: string | undefined;
}

const sessions = new Map<string, SessionState>();
const sessionOf = (key: string): SessionState => {
  const found = sessions.get(key);
  if (found !== undefined) return found;
  const made: SessionState = { exchange: initialExchange(), bearerToken: undefined };
  sessions.set(key, made);
  return made;
};

const complete = (result: Outcome, e: Exchange): Exchange => ({ ...e, phase: "Done", result });

function consistentCreate(reply: CreateAnswer): boolean {
  if (reply.kind === "RowCreated") return reply.row.serverId !== "" && reply.row.status === "AwaitingTrace";
  if (reply.kind === "RowExisting") return reply.row.serverId !== "" && reply.row.status !== "NoRow";
  return reply.kind !== "NoCreate" && reply.row.serverId === "" && reply.row.status === "NoRow";
}

async function dispatchEvent(key: string, event: Event, by: number): Promise<"accepted" | "refused"> {
  const session = sessionOf(key);
  const e = session.exchange;
  switch (event.type) {
    case "begin": {
      if ((e.phase !== "Idle" && e.phase !== "Done") || event.attempt <= e.attempt || event.attempt <= 0 || event.key === "") return "refused";
      session.bearerToken = undefined;
      session.exchange = { ...initialExchange(), phase: "Starting", now: e.now, attempt: event.attempt, key: event.key, standingEpoch: e.standingEpoch };
      return "accepted";
    }
    case "observeTime": {
      if (by !== clockService || event.time < e.now || event.time > maxTime) return "refused";
      session.exchange = { ...e, now: event.time };
      return "accepted";
    }
    case "acceptStart": {
      if (by !== identityWorker || e.phase !== "Starting" || event.delay < 1 || event.delay > 10) return "refused";
      session.exchange = { ...e, phase: "StartReply", flow: "FlowPending", flowExpires: e.now + flowLifetime, initialDelay: event.delay, retryDelay: event.delay };
      return "accepted";
    }
    case "limitStart": {
      if (by !== identityWorker || e.phase !== "Starting") return "refused";
      session.exchange = complete("StartLimited", e);
      return "accepted";
    }
    case "receiveStart": {
      if (e.phase !== "StartReply" || event.attempt !== e.attempt) return "refused";
      session.exchange = event.valid ? { ...e, phase: "Waiting", displayed: true } : complete("StartError", e);
      return "accepted";
    }
    case "beginCallback": {
      if (by !== identityWorker || !e.displayed || e.flow !== "FlowPending" || e.now >= e.flowExpires) return "refused";
      session.exchange = { ...e, flow: "CallbackProcessing" };
      return "accepted";
    }
    case "completeCallback": {
      if (by !== identityWorker || e.flow !== "CallbackProcessing" || event.actor <= 0) return "refused";
      session.exchange = { ...e, flow: "CallbackComplete", actor: event.actor };
      return "accepted";
    }
    case "failCallback": {
      if (by !== identityWorker || e.flow !== "CallbackProcessing") return "refused";
      session.exchange = { ...e, flow: "CallbackFailed" };
      return "accepted";
    }
    case "purgeExpired": {
      if (by !== identityWorker || e.flow === "FlowNone" || e.flow === "FlowPurged" || e.now < e.flowExpires) return "refused";
      if (e.flow === "AssertionIssued" && e.now < e.assertionExpires) return "refused";
      session.exchange = { ...e, flow: "FlowPurged" };
      return "accepted";
    }
    case "waitPoll": {
      if (e.phase !== "Waiting" || e.now > maxTime) return "refused";
      session.exchange = e.now >= e.flowExpires ? complete("FlowTimeout", e) : { ...e, phase: "Polling", now: e.now + e.retryDelay };
      return "accepted";
    }
    case "acceptPoll": {
      if (by !== identityWorker || e.phase !== "Polling") return "refused";
      if (e.flow === "FlowPurged") session.exchange = { ...e, phase: "PollReply", poll: "FlowGone" };
      else if (e.flow === "CallbackFailed") session.exchange = { ...e, phase: "PollReply", poll: "FlowFailed" };
      else if (e.now >= e.flowExpires) session.exchange = { ...e, phase: "PollReply", poll: "FlowExpired" };
      else if (e.flow === "AssertionIssued") session.exchange = { ...e, phase: "PollReply", poll: "FlowGone" };
      else if (e.flow === "CallbackComplete") {
        session.exchange = { ...e, phase: "PollReply", poll: "AssertionReturned", flow: "AssertionIssued", assertionIssuedAt: e.now, assertionExpires: e.now + assertionLifetime };
      } else {
        session.exchange = { ...e, phase: "PollReply", poll: "PollPending" };
      }
      return "accepted";
    }
    case "limitPoll": {
      if (by !== identityWorker || e.phase !== "Polling") return "refused";
      session.exchange = { ...e, phase: "PollReply", poll: "PollLimited" };
      return "accepted";
    }
    case "receivePoll": {
      if (e.phase !== "PollReply" || event.attempt !== e.attempt) return "refused";
      if (e.poll === "PollPending" && (event.retry < e.initialDelay || event.retry > 10)) return "refused";
      if (!event.valid || e.poll === "PollLimited" || e.poll === "FlowGone") session.exchange = complete("PollError", e);
      else if (e.poll === "FlowFailed") session.exchange = complete("FlowRefused", e);
      else if (e.poll === "FlowExpired") session.exchange = complete("FlowTimeout", e);
      else if (e.poll === "PollPending") session.exchange = { ...e, phase: "Waiting", retryDelay: event.retry };
      else if (e.now >= e.assertionExpires) session.exchange = complete("AssertionTimeout", e);
      else session.exchange = { ...e, phase: "Exchanging" };
      return "accepted";
    }
    case "exchange": {
      if (by !== traceApi || e.phase !== "Exchanging") return "refused";
      const assertion = event.exactAssertion ? "a".repeat(48) : "short";
      const assertionValid = validAssertion(assertion) && event.exactAssertion;
      if (!assertionValid || e.now >= e.assertionExpires || e.assertionConsumed) {
        session.exchange = complete("IdentityRefused", e);
        return "accepted";
      }
      const issuedAt = e.now;
      const expiresAt = issuedAt + bearerLifetime;
      if (event.signed) {
        const token = await runtime.runPromise(signToken({
          githubId: String(e.actor),
          githubLogin: `actor-${e.actor}`,
          roles: ["contributor"],
          issuedAt,
          expiresAt,
          tokenId: `jti_session_${e.attempt}_${issuedAt}`.padEnd(20, "0"),
        }));
        if (!tokenBounded(token.length) || !writerRole("contributor") || !roleKept("contributor", false)) {
          throw new Error("signed contributor token failed bearer invariants");
        }
        session.bearerToken = token;
      } else {
        session.bearerToken = undefined;
      }
      session.exchange = {
        ...e,
        phase: "AuthReply",
        assertionConsumed: true,
        minted: event.signed,
        role: event.signed ? "ContributorRole" : "NoRole",
        bearerIssuedAt: issuedAt,
        bearerExpires: expiresAt,
      };
      return "accepted";
    }
    case "receiveBearer": {
      if (e.phase !== "AuthReply" || event.attempt !== e.attempt) return "refused";
      session.exchange = event.valid && e.minted ? { ...e, phase: "Authenticating" } : complete("SessionError", e);
      return "accepted";
    }
    case "observeStanding": {
      if (by !== standingService || event.actor <= 0 || event.actor !== e.actor || event.epoch <= e.standingEpoch) return "refused";
      session.exchange = { ...e, banned: event.banned, standingEpoch: event.epoch };
      return "accepted";
    }
    case "authenticateCreate": {
      if (by !== traceApi || e.phase !== "Authenticating") return "refused";
      const timely = claimsTimely(e.bearerIssuedAt, e.bearerExpires, e.now, false);
      if (!timely || e.now >= e.bearerExpires) session.exchange = complete("RunRefused", e);
      else if (e.banned) session.exchange = complete("BannedRefused", e);
      else session.exchange = { ...e, phase: "Inserting" };
      return "accepted";
    }
    case "commitCreate": {
      if (by !== traceApi || e.phase !== "Inserting" || !consistentCreate(event.reply) || (e.banned && event.reply.kind === "RowCreated")) return "refused";
      session.exchange = { ...e, phase: "CreateReply", created: event.reply.kind, snapshot: event.reply.row };
      return "accepted";
    }
    case "receiveCreate": {
      if (e.phase !== "CreateReply" || event.attempt !== e.attempt) return "refused";
      if (e.created === "RowConflict") session.exchange = complete("RunConflict", e);
      else if (e.created === "RowBanned") session.exchange = complete("BannedRefused", e);
      else if (event.exactSchema && e.snapshot.serverId !== "") session.exchange = complete("Ready", e);
      else session.exchange = complete("WriteError", e);
      return "accepted";
    }
    case "interrupt": {
      if (e.phase === "Idle" || e.phase === "Done") return "refused";
      session.exchange = complete("Interrupted", e);
      return "accepted";
    }
    case "transportFails": {
      if (e.phase !== "Starting" && e.phase !== "Polling" && e.phase !== "Exchanging" && e.phase !== "Authenticating") return "refused";
      session.exchange = complete("TransportError", e);
      return "accepted";
    }
  }
}

export const driver: Driver & AsyncDisposable = {
  reset: () => sessions.clear(),
  dispatch: (key, event, by) => dispatchEvent(key, event, Number(by)),
  observe: (key) => sessionOf(key).exchange,
  [Symbol.asyncDispose]: () => runtime.dispose(),
};

export const options: Options = { keys: ["session"] };
