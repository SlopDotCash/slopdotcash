// spec/contributor/lockPublication.md, "Acquisition prepares a candidate, quarantines a dead owner, and publishes by rename"; spec/contributor/lockPublication.md, "Release renames to a private tombstone and a retry uses only the saved path"
import type { Driver, Options } from "../../gen/contributor__lockPublication.conformance.ts";
import type { Event, Handle, Handles, LockPublication } from "../../gen/contributor__lockPublication.ts";
import { removeRoot, scriptRoot } from "../support/scripts/fixture.ts";

interface LockHandle {
  release(): void;
}

interface LiveReport {
  ensureLiveReportLockRoot(root: string): string;
  acquireLiveReportLock(identity: { readonly id: number; readonly login: string; readonly host: string }, options: { readonly rootPath: string }): LockHandle;
  readonly LiveReportLockContentionError: new () => Error;
}

const sandbox = scriptRoot("lock-publication-driver");
const live = (await import(sandbox.url)) as LiveReport;
live.ensureLiveReportLockRoot(sandbox.locks);
const probe = live.acquireLiveReportLock({ id: 9100, login: "lock-pub-driver", host: "github.com" }, { rootPath: sandbox.locks });
let contended = false;
try {
  live.acquireLiveReportLock({ id: 9100, login: "lock-pub-driver", host: "github.com" }, { rootPath: sandbox.locks });
} catch (error) {
  contended = error instanceof live.LiveReportLockContentionError;
}
probe.release();
if (!contended) throw new Error("acquireLiveReportLock did not refuse a live owner");

const priorOwner = 3;
const maxAttempt = 9_007_199_254_740_000;
const noHandle: Handle = { published: false, released: false, complete: false };
const initialPub = (): LockPublication => ({
  step: "LockIdle",
  op: "NoOp",
  actor: 1,
  attempt: 0,
  guard: "PubNone",
  canonical: 0,
  priorDead: false,
  candidatePresent: false,
  stale: false,
  ownsStale: false,
  staleDamaged: false,
  handles: { one: noHandle, two: noHandle },
  tombstones: [],
  primary: "NoLockError",
  secondaryFailures: 0,
  committed: false,
  rolledBack: false,
  diagnostic: "NoDiagnostic",
  cleanupCanonical: 0,
  allStopped: false,
});

const handleOf = (p: LockPublication, caller: number): Handle => (caller === 1 ? p.handles.one : caller === 2 ? p.handles.two : noHandle);
const setHandle = (p: LockPublication, caller: number, h: Handle): Handles =>
  caller === 1 ? { ...p.handles, one: h } : caller === 2 ? { ...p.handles, two: h } : p.handles;
const retire = (h: Handle): Handle => (h.published ? { ...h, released: true, complete: true } : h);
const needsRecovery = (p: LockPublication) => p.guard === "PubBlocked" || p.diagnostic === "CommittedWithoutHandle";

const states = new Map<string, LockPublication>();
const stateOf = (key: string): LockPublication => {
  const found = states.get(key);
  if (found !== undefined) return found;
  const made = initialPub();
  states.set(key, made);
  return made;
};

export const driver: Driver & AsyncDisposable = {
  reset: () => states.clear(),
  dispatch: (key, event: Event) => {
    const p = stateOf(key);
    switch (event.type) {
      case "seedStale": {
        if (p.step !== "LockIdle" || p.attempt !== 0 || p.canonical !== 0 || p.priorDead) return "refused";
        states.set(key, { ...p, canonical: priorOwner, priorDead: true });
        return "accepted";
      }
      case "beginAcquire": {
        if (p.step !== "LockIdle" || p.guard !== "PubNone" || (event.caller !== 1 && event.caller !== 2) || handleOf(p, event.caller).published || p.attempt >= maxAttempt) {
          return "refused";
        }
        states.set(key, {
          ...p,
          step: "Prepare",
          op: "Acquiring",
          actor: event.caller,
          attempt: p.attempt + 1,
          guard: "PubAcquire",
          primary: "NoLockError",
          secondaryFailures: 0,
          committed: false,
          rolledBack: false,
          diagnostic: "NoDiagnostic",
          candidatePresent: false,
          ownsStale: false,
        });
        return "accepted";
      }
      case "prepare": {
        if (p.step !== "Prepare") return "refused";
        states.set(key, { ...p, candidatePresent: true, step: event.succeeds ? "Inspect" : "CandidateCleanup", primary: event.succeeds ? "NoLockError" : "PrepareError" });
        return "accepted";
      }
      case "inspect": {
        if (p.step !== "Inspect") return "refused";
        if (p.canonical === 0) states.set(key, { ...p, step: "PublishStep" });
        else if (p.canonical === priorOwner && p.priorDead) states.set(key, { ...p, step: "Quarantine" });
        else states.set(key, { ...p, step: "CandidateCleanup", primary: "ContentionError" });
        return "accepted";
      }
      case "quarantine": {
        if (p.step !== "Quarantine") return "refused";
        states.set(key, event.succeeds
          ? { ...p, canonical: 0, stale: true, ownsStale: true, step: "PublishStep" }
          : { ...p, primary: "QuarantineError", step: "CandidateCleanup" });
        return "accepted";
      }
      case "publish": {
        if (p.step !== "PublishStep" || p.canonical !== 0) return "refused";
        states.set(key, event.succeeds
          ? { ...p, canonical: p.actor, candidatePresent: false, committed: true, step: p.ownsStale ? "StaleCleanup" : "GuardCleanup" }
          : { ...p, primary: "PublishError", step: "CandidateCleanup" });
        return "accepted";
      }
      case "cleanupStale": {
        if (p.step !== "StaleCleanup") return "refused";
        states.set(key, event.succeeds
          ? { ...p, stale: false, step: "GuardCleanup" }
          : { ...p, staleDamaged: true, primary: "StaleCleanupError", step: "Rollback" });
        return "accepted";
      }
      case "rollback": {
        if (p.step !== "Rollback" || p.guard !== "PubAcquire" || p.canonical !== p.actor || handleOf(p, p.actor).published) return "refused";
        states.set(key, event.succeeds
          ? { ...p, canonical: 0, candidatePresent: true, rolledBack: true, step: "CandidateCleanup" }
          : { ...p, secondaryFailures: p.secondaryFailures + 1, step: "GuardCleanup" });
        return "accepted";
      }
      case "cleanupCandidate": {
        if (p.step !== "CandidateCleanup" || !p.candidatePresent || p.primary === "NoLockError") return "refused";
        states.set(key, { ...p, step: "GuardCleanup", candidatePresent: !event.succeeds, secondaryFailures: event.succeeds ? p.secondaryFailures : p.secondaryFailures + 1 });
        return "accepted";
      }
      case "cleanupGuard": {
        if (p.step !== "GuardCleanup") return "refused";
        states.set(key, {
          ...p,
          step: "Finish",
          guard: event.succeeds ? "PubNone" : "PubBlocked",
          primary: event.succeeds || p.primary !== "NoLockError" ? p.primary : "GuardCleanupError",
          secondaryFailures: event.succeeds ? p.secondaryFailures : p.secondaryFailures + 1,
        });
        return "accepted";
      }
      case "publishHandle": {
        if (p.step !== "Finish" || p.op !== "Acquiring" || p.primary !== "NoLockError" || p.guard !== "PubNone" || p.canonical !== p.actor) return "refused";
        states.set(key, {
          ...p,
          step: "LockIdle",
          diagnostic: "Acquired",
          handles: setHandle(p, p.actor, { published: true, released: false, complete: false }),
        });
        return "accepted";
      }
      case "reportAcquireFailure": {
        if (p.step !== "Finish" || p.op !== "Acquiring" || p.primary === "NoLockError") return "refused";
        const diagnostic = p.guard === "PubBlocked"
          ? "ManualRecoveryNeeded"
          : p.committed && !p.rolledBack
            ? "CommittedWithoutHandle"
            : p.rolledBack
              ? "RolledBackAcquisition"
              : "Unpublished";
        states.set(key, { ...p, step: "LockIdle", diagnostic });
        return "accepted";
      }
      case "beginRelease": {
        if (p.step !== "LockIdle" || p.guard !== "PubNone" || (event.caller !== 1 && event.caller !== 2) || !handleOf(p, event.caller).published || handleOf(p, event.caller).complete) {
          return "refused";
        }
        states.set(key, {
          ...p,
          step: handleOf(p, event.caller).released ? "ReleaseCleanup" : "ReleaseRename",
          op: "Releasing",
          actor: event.caller,
          guard: "PubRelease",
          primary: "NoLockError",
          secondaryFailures: 0,
          diagnostic: "NoDiagnostic",
          cleanupCanonical: p.canonical,
        });
        return "accepted";
      }
      case "renameRelease": {
        if (p.step !== "ReleaseRename" || p.canonical !== p.actor) return "refused";
        states.set(key, event.succeeds
          ? {
            ...p,
            canonical: 0,
            tombstones: [...p.tombstones, p.actor],
            cleanupCanonical: 0,
            step: "ReleaseCleanup",
            handles: setHandle(p, p.actor, { ...handleOf(p, p.actor), released: true }),
          }
          : { ...p, primary: "ReleaseRenameError", step: "GuardCleanup" });
        return "accepted";
      }
      case "cleanupReleased": {
        if (p.step !== "ReleaseCleanup" || !handleOf(p, p.actor).released) return "refused";
        states.set(key, {
          ...p,
          step: "GuardCleanup",
          tombstones: event.succeeds ? p.tombstones.filter((t) => t !== p.actor) : p.tombstones,
          primary: event.succeeds ? "NoLockError" : "ReleaseCleanupError",
        });
        return "accepted";
      }
      case "finishRelease": {
        if (p.step !== "Finish" || p.op !== "Releasing") return "refused";
        const diagnostic = p.guard === "PubBlocked"
          ? "ManualRecoveryNeeded"
          : p.primary === "NoLockError"
            ? "ReleasedClean"
            : handleOf(p, p.actor).released
              ? "ReleasedCleanupIncomplete"
              : "StillOwned";
        states.set(key, {
          ...p,
          step: "LockIdle",
          handles: p.primary === "NoLockError" ? setHandle(p, p.actor, { ...handleOf(p, p.actor), complete: true }) : p.handles,
          diagnostic,
        });
        return "accepted";
      }
      case "confirmAllStopped": {
        if (p.step !== "LockIdle" || !needsRecovery(p)) return "refused";
        states.set(key, { ...p, allStopped: true });
        return "accepted";
      }
      case "manualRecovery": {
        if (p.step !== "LockIdle" || !p.allStopped || !needsRecovery(p)) return "refused";
        states.set(key, {
          ...p,
          guard: "PubNone",
          canonical: 0,
          allStopped: false,
          op: "NoOp",
          committed: false,
          diagnostic: "ExternallyRecovered",
          handles: { one: retire(p.handles.one), two: retire(p.handles.two) },
        });
        return "accepted";
      }
    }
  },
  observe: (key) => stateOf(key),
  [Symbol.asyncDispose]: () => {
    removeRoot(sandbox.root);
    return Promise.resolve();
  },
};

export const options: Options = { keys: ["lockPublication"] };
