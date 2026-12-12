// spec/contributor/localReceipt.md, "Prepare and validate the candidate before moving any durable completion"; spec/contributor/localReceipt.md, "Publication, temporary cleanup and active-file removal are separate outcomes"
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { Driver, Options } from "../../gen/contributor__localReceipt.conformance.ts";
import type { Declared, Event, LocalReceipt, ReceiptFile } from "../../gen/contributor__localReceipt.ts";
import type { Installation, Version } from "../../gen/contributor__installation.ts";
import { removeRoot, scriptRoot } from "../support/scripts/fixture.ts";

interface RunReceiptScript {
  declaredIdentity(value: string, field: string, kind: "provider" | "model" | "client", maxLength?: number): string;
}

const sandbox = scriptRoot("local-receipt-driver", "example/project", ["run-receipt.mjs"]);
const receiptScript = (await import(pathToFileURL(join(sandbox.scripts, "run-receipt.mjs")).href)) as RunReceiptScript;

const noVersion: Version = { template: "", revision: 0, digest: "" };
const noCandidate: ReceiptFile = { digest: "", completionAt: 0, valid: false };
const noDeclared: Declared = { provider: "", model: "", client: "", lane: "ContributionLane" };
const initialReceipt = (): LocalReceipt => ({
  started: false,
  active: false,
  startedAt: 0,
  consent: false,
  capture: "Unavailable",
  declared: noDeclared,
  installed: noVersion,
  finish: "Idle",
  candidate: noCandidate,
  temporary: false,
  completed: noCandidate,
  result: "NoExit",
});

const sameVersion = (a: Version, b: Version) => a.template === b.template && a.revision === b.revision && a.digest === b.digest;
const hasVersion = (list: ReadonlyArray<Version>, target: Version) => list.some((entry) => sameVersion(entry, target));
const validVersion = (v: Version) => v.template !== "" && v.revision > 0 && v.digest !== "";
const openAttempt = (i: Installation) => i.phase !== "Idle" && i.phase !== "Complete" && i.phase !== "Failed";

function declaredExactly(d: Declared): boolean {
  try {
    receiptScript.declaredIdentity(d.provider, "--provider", "provider", 64);
    receiptScript.declaredIdentity(d.model, "--model", "model", 128);
    receiptScript.declaredIdentity(d.client, "--client", "client", 64);
    return true;
  } catch {
    return false;
  }
}

function consistentInstallation(i: Installation): boolean {
  const identities = i.project > 0 && i.attempt >= 0 && i.active.revision >= 0
    && i.versions.every(validVersion)
    && (i.active.revision <= 0 || validVersion(i.active))
    && (!openAttempt(i) || (validVersion(i.target) && i.attempt > 0 && i.locked))
    && i.workRoots.every((id) => id > 0 && id <= i.attempt)
    && i.temporaryLinks.every((id) => id > 0 && id <= i.attempt);
  const successReadback = i.phase !== "Complete" || (i.readback && i.primary === "NoError");
  const activeRetained = i.active.revision <= 0 || hasVersion(i.versions, i.active);
  const verifiedStage = i.phase === "VerifiedBytes" || i.phase === "Retained" || i.phase === "LinkReady" || i.phase === "Committed" || i.phase === "ReadBack";
  const verifyingStage = i.phase === "Verifying" || verifiedStage;
  const candidateVerified = (!verifyingStage || i.admitted)
    && (!verifiedStage || (i.cleared && i.inspection === "InspectClear" && !hasVersion(i.riskVersions, i.target)));
  const retainedStage = i.phase === "Retained" || i.phase === "LinkReady" || i.phase === "Committed" || i.phase === "ReadBack";
  const candidateRetained = !retainedStage || hasVersion(i.versions, i.target);
  const uncommittedActive = !(openAttempt(i) && !i.committed) || sameVersion(i.active, i.old);
  const cleanupFacts = i.stagedCandidates.every((id) => i.workRoots.includes(id))
    && (i.phase !== "Cleaning" || i.workRoots.includes(i.attempt))
    && (!((i.phase === "Cleaning" || i.phase === "Closing") && i.primary === "NoError") || i.readback);
  const activationOutput = i.output !== "Activated" || (i.committed && i.readback);
  const publishedStage = (!(i.phase === "Committed" || i.phase === "ReadBack") || i.committed)
    && (i.phase !== "ReadBack" || i.readback);
  const localMatches = (i.local !== "LocalAuthorized" || (sameVersion(i.localVersion, i.active) && validVersion(i.active)))
    && (i.local === "LocalAuthorized" || sameVersion(i.localVersion, noVersion));
  return identities && successReadback && activeRetained && candidateVerified && candidateRetained
    && uncommittedActive && cleanupFacts && activationOutput && publishedStage && localMatches;
}

function authorizedForStart(i: Installation): boolean {
  return !openAttempt(i) && i.local === "LocalAuthorized" && sameVersion(i.localVersion, i.active) && validVersion(i.active);
}

const validCandidate = (s: LocalReceipt) => s.candidate.valid && s.candidate.digest !== "" && s.candidate.completionAt >= s.startedAt;

const receipts = new Map<string, LocalReceipt>();
const receiptOf = (key: string): LocalReceipt => {
  const found = receipts.get(key);
  if (found !== undefined) return found;
  const made = initialReceipt();
  receipts.set(key, made);
  return made;
};

export const driver: Driver & AsyncDisposable = {
  reset: () => receipts.clear(),
  dispatch: (key, event: Event) => {
    const s = receiptOf(key);
    switch (event.type) {
      case "start": {
        if (s.started || event.startedAt <= 0 || !declaredExactly(event.declared) || !consistentInstallation(event.install) || !authorizedForStart(event.install)) {
          return "refused";
        }
        receipts.set(key, {
          ...s,
          started: true,
          active: true,
          startedAt: event.startedAt,
          consent: event.consent,
          declared: event.declared,
          installed: event.install.active,
          capture: event.consent && event.available ? "Capturing" : "Unavailable",
        });
        return "accepted";
      }
      case "prepareFinish": {
        if (!s.active || s.finish !== "Idle" || s.completed.digest !== "") return "refused";
        receipts.set(key, { ...s, finish: "Preparing", candidate: event.candidate, result: "Working" });
        return "accepted";
      }
      case "validate": {
        if (s.finish !== "Preparing" || !validCandidate(s)) return "refused";
        receipts.set(key, { ...s, finish: "Validated" });
        return "accepted";
      }
      case "reject": {
        if (s.finish !== "Preparing" || validCandidate(s)) return "refused";
        receipts.set(key, { ...s, finish: "Idle", result: "Failed" });
        return "accepted";
      }
      case "stage": {
        if (s.finish !== "Validated") return "refused";
        receipts.set(key, { ...s, finish: "Staged", temporary: true });
        return "accepted";
      }
      case "publish": {
        if (s.finish !== "Staged" || !s.temporary || s.completed.digest !== "") return "refused";
        receipts.set(key, {
          ...s,
          finish: "Published",
          completed: { digest: s.candidate.digest, completionAt: s.candidate.completionAt, valid: true },
        });
        return "accepted";
      }
      case "competingWriter": {
        if ((s.finish !== "Staged" && s.finish !== "Validated") || s.completed.digest !== "" || event.contender.digest === "" || !event.contender.valid || event.contender.completionAt < s.startedAt) {
          return "refused";
        }
        receipts.set(key, {
          ...s,
          completed: { digest: event.contender.digest, completionAt: event.contender.completionAt, valid: true },
        });
        return "accepted";
      }
      case "cleanupTemporary": {
        if (!s.temporary || (s.finish !== "Published" && s.result !== "Failed")) return "refused";
        receipts.set(key, event.succeeds ? { ...s, temporary: false } : { ...s, finish: "Idle", result: "Failed" });
        return "accepted";
      }
      case "removeActive": {
        if (s.finish !== "Published" || s.temporary) return "refused";
        receipts.set(key, { ...s, finish: "Idle", active: !event.succeeds, result: event.succeeds ? "Succeeded" : "Failed" });
        return "accepted";
      }
      case "failBeforeCommit": {
        if (s.completed.digest !== "" || (s.finish !== "Preparing" && s.finish !== "Validated" && s.finish !== "Staged")) return "refused";
        receipts.set(key, { ...s, finish: "Idle", result: "Failed" });
        return "accepted";
      }
      case "replayCompleted": {
        if (s.completed.digest === "" || s.finish === "Published") return "refused";
        const ok = s.completed.valid && event.identityMatches && (!s.active || event.cleanupWorks);
        receipts.set(key, ok ? { ...s, active: false, finish: "Idle", result: "Succeeded" } : { ...s, finish: "Idle", result: "Failed" });
        return "accepted";
      }
      case "observeInvalidHistory": {
        if (!s.active || s.finish !== "Idle" || s.completed.digest !== "" || event.digest === "") return "refused";
        receipts.set(key, { ...s, completed: { digest: event.digest, completionAt: -1, valid: false } });
        return "accepted";
      }
    }
  },
  observe: (key) => receiptOf(key),
  [Symbol.asyncDispose]: () => {
    removeRoot(sandbox.root);
    return Promise.resolve();
  },
};

export const options: Options = { keys: ["localReceipt"] };
