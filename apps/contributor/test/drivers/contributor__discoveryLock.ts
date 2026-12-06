// spec/contributor/discoveryLock.md, "Acquisition scans for a clear lock under a guard that excludes startup"; spec/contributor/discoveryLock.md, "Process deaths keep the lock until the command is provably gone"
import type { Driver, Options } from "../../gen/contributor__discoveryLock.conformance.ts";
import type { DiscoveryLock, Event } from "../../gen/contributor__discoveryLock.ts";
import type { Completion } from "../../gen/contributor__commandCompletion.ts";
import { removeRoot, scriptRoot } from "../support/scripts/fixture.ts";

interface LiveReport {
  ensureLiveReportLockRoot(root: string): string;
  readLiveReportProcessIdentity(pid: number): string | null;
  readonly LiveReportLockContentionError: new () => Error;
}

const sandbox = scriptRoot("discovery-lock-driver");
const live = (await import(sandbox.url)) as LiveReport;
live.ensureLiveReportLockRoot(sandbox.locks);
if (process.platform !== "win32" && live.readLiveReportProcessIdentity(process.pid) === null) {
  throw new Error("live-report.mjs could not read the current process identity");
}

const maxCount = 9_007_199_254_740_000;
const initialLock = (): DiscoveryLock => ({
  owner: 0,
  parentLive: false,
  generation: 0,
  guard: "NoGuard",
  candidate: 0,
  observedClear: false,
  requestOwner: 0,
  requestPresent: false,
  helperLive: false,
  phase: "HelperNone",
  commandLease: false,
  childLive: false,
  childPublished: false,
  closeObserved: false,
  launchOwner: 0,
  primary: "NoLockFailure",
  timeElapsed: false,
  stalePending: false,
  staleRemnants: 0,
  takeovers: 0,
  aggregate: false,
  contentions: 0,
  releaseFailures: 0,
  waiting: [],
  contended: [],
  raced: false,
});

const commandActive = (s: DiscoveryLock) => s.commandLease && (s.helperLive || !s.childPublished || s.childLive);
const idleHelper = (s: DiscoveryLock) => s.phase === "HelperNone" || s.phase === "HelperDone" || s.phase === "HelperRefused";

function reportReleasable(report: Completion): boolean {
  const canRelease = report.phase === "Releasing";
  const cleanupOrder = (!(report.phase === "Running" || report.phase === "CleaningRequest") || !report.requestCleanupFailed)
    && (report.phase === "Done" || !report.releaseFailed)
    && (!(report.phase === "Running" || report.phase === "CleaningRequest" || report.phase === "Classifying") || !report.reportPublished);
  const published = (!report.reportPublished || (report.command === "SuccessfulCommand" && !report.requestCleanupFailed))
    && (!(report.phase === "Releasing" && report.primary === "NoFailure") || report.reportPublished);
  return canRelease && cleanupOrder && published;
}

const locks = new Map<string, DiscoveryLock>();
const lockOf = (key: string): DiscoveryLock => {
  const found = locks.get(key);
  if (found !== undefined) return found;
  const made = initialLock();
  locks.set(key, made);
  return made;
};

export const driver: Driver & AsyncDisposable = {
  reset: () => locks.clear(),
  dispatch: (key, event: Event) => {
    const s = lockOf(key);
    switch (event.type) {
      case "invoke": {
        if (event.owner <= 0 || event.owner === s.owner || s.waiting.includes(event.owner) || s.contended.includes(event.owner) || event.owner === s.candidate) {
          return "refused";
        }
        locks.set(key, { ...s, waiting: [...s.waiting, event.owner], raced: s.raced || s.waiting.length > 0 || s.guard === "AcquireGuard" });
        return "accepted";
      }
      case "enterAcquire": {
        if (s.guard !== "NoGuard" || !s.waiting.includes(event.owner) || s.generation >= maxCount || s.aggregate) return "refused";
        locks.set(key, { ...s, guard: "AcquireGuard", candidate: event.owner, observedClear: false, waiting: s.waiting.filter((x) => x !== event.owner) });
        return "accepted";
      }
      case "observeClear": {
        if (s.guard !== "AcquireGuard" || s.parentLive || commandActive(s)) return "refused";
        locks.set(key, { ...s, observedClear: true });
        return "accepted";
      }
      case "commitAcquire": {
        if (s.guard !== "AcquireGuard" || !s.observedClear || s.stalePending || s.takeovers >= maxCount) return "refused";
        locks.set(key, {
          ...s,
          owner: s.candidate,
          parentLive: true,
          generation: s.generation + 1,
          commandLease: false,
          childPublished: false,
          requestPresent: false,
          primary: "NoLockFailure",
          phase: s.helperLive ? s.phase : "HelperNone",
          guard: s.owner === 0 ? "NoGuard" : "AcquireGuard",
          stalePending: s.owner !== 0,
          takeovers: s.owner === 0 ? s.takeovers : s.takeovers + 1,
        });
        return "accepted";
      }
      case "refuseAcquire": {
        if (s.guard !== "AcquireGuard" || s.observedClear) return "refused";
        const err = new live.LiveReportLockContentionError();
        if (!(err instanceof Error)) throw new Error("unexpected contention error");
        locks.set(key, { ...s, guard: "NoGuard", contentions: s.contentions + 1, contended: [...s.contended, s.candidate] });
        return "accepted";
      }
      case "contend": {
        if (!s.waiting.includes(event.owner) || (s.guard === "NoGuard" && !s.parentLive && !commandActive(s)) || s.contentions >= maxCount) return "refused";
        locks.set(key, { ...s, contentions: s.contentions + 1, waiting: s.waiting.filter((x) => x !== event.owner), contended: [...s.contended, event.owner] });
        return "accepted";
      }
      case "finishStaleCleanup": {
        if (s.guard !== "AcquireGuard" || !s.stalePending || s.staleRemnants >= maxCount) return "refused";
        if (event.cleanup === "StaleRemoved") {
          locks.set(key, { ...s, guard: "NoGuard", stalePending: false });
        } else if (event.cleanup === "CleanupFails") {
          locks.set(key, { ...s, guard: "NoGuard", stalePending: false, owner: 0, parentLive: false, staleRemnants: s.staleRemnants + 1, primary: "StaleCleanupFailure" });
        } else {
          locks.set(key, { ...s, guard: "NoGuard", stalePending: false, staleRemnants: s.staleRemnants + 1, aggregate: true, primary: "AggregateCleanupFailure" });
        }
        return "accepted";
      }
      case "request": {
        if (s.guard !== "NoGuard" || s.owner !== event.owner || event.owner <= 0 || !s.parentLive || !idleHelper(s) || commandActive(s) || s.aggregate) return "refused";
        locks.set(key, { ...s, requestOwner: event.owner, requestPresent: true, helperLive: true, phase: "HelperWaiting", primary: "NoLockFailure" });
        return "accepted";
      }
      case "beginStartup": {
        if (s.guard !== "NoGuard" || !s.helperLive || s.phase !== "HelperWaiting") return "refused";
        locks.set(key, { ...s, guard: "StartupGuard", phase: "HelperChecking" });
        return "accepted";
      }
      case "admitStartup": {
        if (s.guard !== "StartupGuard" || s.phase !== "HelperChecking" || s.requestOwner !== s.owner || s.owner === 0 || s.aggregate) return "refused";
        locks.set(key, { ...s, commandLease: true, childPublished: false, closeObserved: false, phase: "HelperAdmitted" });
        return "accepted";
      }
      case "refuseStartup": {
        if (s.guard !== "StartupGuard" || s.phase !== "HelperChecking" || (s.requestOwner === s.owner && s.owner !== 0 && !s.aggregate)) return "refused";
        locks.set(key, { ...s, guard: "NoGuard", helperLive: false, phase: "HelperRefused" });
        return "accepted";
      }
      case "spawnChild": {
        if (s.guard !== "StartupGuard" || s.phase !== "HelperAdmitted" || !s.helperLive) return "refused";
        locks.set(key, { ...s, childLive: true, launchOwner: s.owner, phase: "ChildUnpublished" });
        return "accepted";
      }
      case "publishChild": {
        if (s.guard !== "StartupGuard" || s.phase !== "ChildUnpublished" || !s.helperLive || !s.childLive) return "refused";
        locks.set(key, { ...s, childPublished: true, phase: "ChildPublished" });
        return "accepted";
      }
      case "failBookkeeping": {
        if (s.guard !== "StartupGuard" || (s.phase !== "HelperAdmitted" && s.phase !== "ChildUnpublished" && s.phase !== "HelperClosed")) return "refused";
        locks.set(key, { ...s, phase: "HelperClosing", primary: "BookkeepingFailure" });
        return "accepted";
      }
      case "observeFailedSpawnClosed": {
        if (s.guard !== "StartupGuard" || s.phase !== "HelperClosing" || s.childLive) return "refused";
        locks.set(key, { ...s, closeObserved: true });
        return "accepted";
      }
      case "releaseStartup": {
        if (s.guard !== "StartupGuard" || !s.helperLive) return "refused";
        if (!s.childPublished && (s.childLive || !s.closeObserved)) return "refused";
        if (s.phase !== "ChildPublished" && s.phase !== "HelperClosed" && s.phase !== "HelperClosing") return "refused";
        locks.set(key, { ...s, guard: "NoGuard", phase: s.childLive ? "HelperRunning" : "HelperClosed" });
        return "accepted";
      }
      case "childStops": {
        if (!s.childLive) return "refused";
        locks.set(key, { ...s, childLive: false, closeObserved: true, phase: s.guard === "CrashedGuard" ? "HelperCrashed" : "HelperClosed" });
        return "accepted";
      }
      case "helperDies": {
        if (!s.helperLive) return "refused";
        locks.set(key, {
          ...s,
          helperLive: false,
          guard: s.guard === "StartupGuard" ? "CrashedGuard" : s.guard,
          phase: s.guard === "StartupGuard" || s.commandLease ? "HelperCrashed" : "HelperDone",
        });
        return "accepted";
      }
      case "parentDies": {
        if (!s.parentLive) return "refused";
        locks.set(key, { ...s, parentLive: false });
        return "accepted";
      }
      case "cleanupCommand": {
        if (s.guard !== "NoGuard" || !s.helperLive || !s.commandLease || s.childLive) return "refused";
        locks.set(key, {
          ...s,
          helperLive: false,
          commandLease: event.fails,
          phase: "HelperDone",
          requestPresent: false,
          primary: event.fails && s.primary === "NoLockFailure" ? "CommandCleanupFailure" : s.primary,
        });
        return "accepted";
      }
      case "release": {
        if (s.guard !== "NoGuard" || s.owner !== event.owner || event.owner <= 0 || !s.parentLive || commandActive(s) || s.aggregate || !reportReleasable(event.report) || s.releaseFailures >= maxCount) {
          return "refused";
        }
        locks.set(key, event.fails
          ? { ...s, releaseFailures: s.releaseFailures + 1 }
          : { ...s, owner: 0, parentLive: false, requestPresent: false });
        return "accepted";
      }
      case "observeLegacyLease": {
        if (s.guard !== "NoGuard" || s.owner === 0 || s.phase !== "HelperNone" || s.commandLease || s.helperLive) return "refused";
        locks.set(key, { ...s, parentLive: false, commandLease: true, childPublished: false, childLive: event.live, closeObserved: false, launchOwner: s.owner, phase: "HelperCrashed" });
        return "accepted";
      }
      case "timePasses": {
        locks.set(key, { ...s, timeElapsed: true });
        return "accepted";
      }
      case "manualRecovery": {
        const recoverable = s.guard === "CrashedGuard" || (s.guard === "NoGuard" && s.commandLease && !s.childPublished) || (s.guard === "NoGuard" && s.aggregate);
        if (s.parentLive || s.helperLive || s.childLive || !recoverable) return "refused";
        locks.set(key, { ...s, guard: "NoGuard", commandLease: false, requestPresent: false, phase: "HelperDone", aggregate: false });
        return "accepted";
      }
    }
  },
  observe: (key) => lockOf(key),
  [Symbol.asyncDispose]: () => {
    removeRoot(sandbox.root);
    return Promise.resolve();
  },
};

export const options: Options = { keys: ["discoveryLock"] };
