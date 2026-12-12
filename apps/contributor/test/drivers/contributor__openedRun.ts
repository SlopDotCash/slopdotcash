// spec/contributor/openedRun.md, "One invocation validates the PR, reuses its own run and records one exact event"
import type { Driver, Options } from "../../gen/contributor__openedRun.conformance.ts";
import type { Declaration, Event, OpenedInvocation } from "../../gen/contributor__openedRun.ts";
import type { Exchange } from "../../gen/contributor__sessionExchange.ts";
import { exactClient, exactClientVersion, exactModel, exactProvider, validIdentifier, validRepository } from "../../src/runs/validation.ts";
import { contributorLifetimeSeconds } from "../../src/session/bearer.ts";

const flowLifetime = 300;
const assertionLifetime = 90;
const bearerLifetime = contributorLifetimeSeconds;

const initialInvocation = (): OpenedInvocation => ({
  phase: "OpenIdle",
  attempt: 0,
  repository: "o/r",
  prRepository: "",
  prNode: "",
  serverRun: "",
  eventId: "",
  failure: "NoOpenedFailure",
});

function declared(declaration: Declaration): boolean {
  return exactProvider(declaration.provider)
    && exactModel(declaration.model)
    && exactClient(declaration.client)
    && exactClientVersion(declaration.clientVersion);
}

function consistentExchange(e: Exchange): boolean {
  const issued = e.assertionIssuedAt > 0 && (e.flow === "AssertionIssued" || e.flow === "FlowPurged");
  const clockOk = e.now >= 0 && e.standingEpoch >= 0 && e.initialDelay >= 1 && e.initialDelay <= e.retryDelay && e.retryDelay <= 10;
  const actorOk = !(e.flow === "CallbackComplete" || e.flow === "AssertionIssued") || e.actor > 0;
  const lifetimesOk = (e.flow === "FlowNone" || (e.flowExpires > 0 && e.flowExpires <= e.now + flowLifetime))
    && (!(e.flow === "AssertionIssued" || e.assertionIssuedAt > 0) || e.assertionExpires === e.assertionIssuedAt + assertionLifetime)
    && (!e.assertionConsumed || e.bearerExpires === e.bearerIssuedAt + bearerLifetime);
  const roleOk = e.role !== "OperatorRole" && e.minted === (e.role === "ContributorRole");
  const orderOk = (!e.minted || e.assertionConsumed)
    && (!e.assertionConsumed || issued)
    && (e.phase !== "Exchanging" || issued)
    && (!(e.phase === "Authenticating" || e.phase === "Inserting" || e.phase === "CreateReply") || e.minted)
    && (!(e.phase === "PollReply" && e.poll === "AssertionReturned") || issued);
  const replyOk = e.snapshot.serverId === "" || (e.snapshot.status !== "NoRow" && e.key !== "" && e.minted && (e.created === "RowCreated" || e.created === "RowExisting") && (e.phase === "CreateReply" || e.phase === "Done"));
  const activeOk = ((e.phase === "Idle" || e.phase === "Done") || (e.attempt > 0 && e.key !== ""))
    && (!(e.phase === "Idle" || e.phase === "Starting") || (e.flow === "FlowNone" && !e.assertionConsumed && !e.minted && e.assertionIssuedAt === 0 && e.poll === "NoPoll"))
    && (e.phase !== "StartReply" || ((e.flow === "FlowPending" || e.flow === "FlowPurged") && e.assertionIssuedAt === 0 && !e.assertionConsumed))
    && (!(e.phase === "Idle" || e.phase === "Starting" || e.phase === "StartReply") || !e.displayed)
    && (e.phase !== "Polling" || e.now > 0)
    && (e.phase !== "PollReply" || e.poll !== "NoPoll");
  const readyOk = e.result !== "Ready" || (e.phase === "Done" && e.snapshot.serverId !== "" && e.minted && (e.created === "RowCreated" || e.created === "RowExisting"));
  return clockOk && actorOk && lifetimesOk && roleOk && orderOk && replyOk && activeOk && readyOk;
}

const invocations = new Map<string, OpenedInvocation>();
const invocationOf = (key: string): OpenedInvocation => {
  const found = invocations.get(key);
  if (found !== undefined) return found;
  const made = initialInvocation();
  invocations.set(key, made);
  return made;
};

export const driver: Driver = {
  reset: () => invocations.clear(),
  dispatch: (key, event: Event) => {
    const current = invocationOf(key);
    switch (event.type) {
      case "begin": {
        const idle = current.phase === "OpenIdle" || current.phase === "Recorded" || current.phase === "OpenFailed";
        if (!idle || event.attempt <= current.attempt) return "refused";
        const fresh: OpenedInvocation = {
          ...current,
          attempt: event.attempt,
          prRepository: event.prRepository,
          prNode: event.prNode,
          serverRun: "",
          eventId: "",
          failure: "NoOpenedFailure",
        };
        const ok = validRepository(event.prRepository) && event.prRepository === current.repository && validIdentifier(event.prNode) && declared(event.declaration);
        invocations.set(key, ok ? { ...fresh, phase: "AwaitingSession" } : { ...fresh, phase: "OpenFailed", failure: "InvalidInput" });
        return "accepted";
      }
      case "receiveSession": {
        if (current.phase !== "AwaitingSession" || event.session.phase !== "Done" || !consistentExchange(event.session)) return "refused";
        if (event.session.result !== "Ready" || event.session.snapshot.serverId === "") {
          invocations.set(key, { ...current, phase: "OpenFailed", failure: "SessionFailed" });
        } else if (event.session.snapshot.status === "Finalized") {
          invocations.set(key, { ...current, phase: "OpenFailed", failure: "RunFinalizedRefused" });
        } else {
          invocations.set(key, { ...current, phase: "AwaitingEvent", serverRun: event.session.snapshot.serverId });
        }
        return "accepted";
      }
      case "receiveEvent": {
        if (current.phase !== "AwaitingEvent") return "refused";
        const matches = event.eventReply.serverRun === current.serverRun && event.eventReply.kind === "PullRequestOpened" && validIdentifier(event.eventReply.eventId);
        invocations.set(key, matches
          ? { ...current, phase: "Recorded", eventId: event.eventReply.eventId }
          : { ...current, phase: "OpenFailed", failure: "MismatchedEvidence" });
        return "accepted";
      }
      case "refuseEvent": {
        if (current.phase !== "AwaitingEvent") return "refused";
        invocations.set(key, { ...current, phase: "OpenFailed", failure: "EventRefused" });
        return "accepted";
      }
    }
  },
  observe: (key) => invocationOf(key),
};

export const options: Options = { keys: ["openedRun"] };
