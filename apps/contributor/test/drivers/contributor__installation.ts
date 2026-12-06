// spec/contributor/installation.md, "A living process acquires the lock before staging an admitted revision"; spec/contributor/installation.md, "Local authorization uses only the verified installed files"
import { isDeepStrictEqual } from "node:util";
import type { Driver, Options } from "../../gen/contributor__installation.conformance.ts";
import type { Event, Installation, ProjectObservation, Version } from "../../gen/contributor__installation.ts";
import type { SkillRead } from "../../gen/contributor__skillAuthority.ts";
import type { ProjectView } from "../../gen/frontend__projections.ts";
import { templatePaths } from "../../src/render/fields.ts";
import { createInstallCommand, productionAuthority } from "../../src/render/installerProgram.ts";
import { generatedSkillName } from "../../src/render/render.ts";
import { validGitSha } from "../../src/runs/validation.ts";

const maxAttempt = 9_007_199_254_740_991;
const noVersion: Version = { template: "", revision: 0, digest: "" };
const initialInstallation = (): Installation => ({
  project: 1,
  phase: "Idle",
  locked: false,
  processAlive: true,
  wrapperAlive: true,
  attempt: 0,
  target: noVersion,
  active: noVersion,
  old: noVersion,
  versions: [],
  explicitRollback: false,
  explicitTemplate: false,
  admitted: false,
  cleared: false,
  inspection: "NotInspected",
  riskVersions: [],
  readback: false,
  committed: false,
  sameBytes: false,
  workRoots: [],
  stagedCandidates: [],
  temporaryLinks: [],
  primary: "NoError",
  cleanupFailed: false,
  local: "NotChecked",
  localVersion: noVersion,
  output: "NoOutput",
  delivered: false,
});

const sameVersion = (a: Version, b: Version) => a.template === b.template && a.revision === b.revision && a.digest === b.digest;
const hasVersion = (list: ReadonlyArray<Version>, target: Version) => list.some((entry) => sameVersion(entry, target));
const validVersion = (v: Version) => v.template !== "" && validGitSha(v.template) && v.revision > 0 && v.digest !== "";
const openAttempt = (i: Installation) => i.phase !== "Idle" && i.phase !== "Complete" && i.phase !== "Failed";
const installable = (view: ProjectView) => view.registered && !view.retired && !view.legacy && !view.paused && !view.flagged && !view.quarantined && view.cleared && view.skillFields;
const installableHere = (i: Installation, observation: ProjectObservation) => observation.project === i.project && installable(observation.view);
const afterWork = (i: Installation) => (i.workRoots.includes(i.attempt) ? "Cleaning" as const : "Closing" as const);
const unchanged = (i: Installation) => sameVersion(i.target, i.active) || (!i.explicitRollback && !i.explicitTemplate && i.sameBytes);
const permitted = (i: Installation, observation: ProjectObservation) => installableHere(i, observation) && i.inspection === "InspectClear" && !hasVersion(i.riskVersions, i.target);

function readAdmittedAndConsistent(read: SkillRead): boolean {
  const production = read.source === "CanonicalApi" || read.source === "Registry" || read.source === "RawFiles" || read.source === "Archive";
  const validSel = read.selection.commit !== "" && (read.selection.role === "StaticSkill"
    ? read.selection.registryDigest === "" && read.selection.registryRevision === 0 && read.selection.project === 0
    : read.selection.registryDigest !== "" && read.selection.registryRevision > 0 && read.selection.project > 0);
  const expectedRendered = {
    templateCommit: read.checked.template.commit,
    revisionDigest: read.checked.revision.digest,
    rules: read.checked.template.rules,
    notes: read.checked.revision.notes,
  };
  const rendersApproved = read.checked.template.commit === read.selection.commit
    && read.checked.revision.digest === read.selection.registryDigest
    && isDeepStrictEqual(read.checked.downloaded, expectedRendered);
  const bytesAdmitted = validSel
    && read.checked.commit === read.selection.commit
    && read.checked.provenance === "Committed"
    && read.checked.completeFiles
    && read.checked.matchingBlobs
    && production
    && (read.selection.role === "StaticSkill" || rendersApproved)
    && (read.selection.role !== "ContributorSkill" || (read.projectOpen && read.projectFresh));
  const attemptsOk = read.attempts >= 0 && read.attempts <= 3
    && (read.transport !== "Retry" || (read.attempts > 0 && read.attempts < 3))
    && (!(read.transport === "Reading" || read.transport === "Downloaded" || read.transport === "Admitted") || read.attempts > 0);
  return read.transport === "Admitted" && bytesAdmitted && attemptsOk && production;
}

function readMatches(i: Installation, read: SkillRead): boolean {
  return readAdmittedAndConsistent(read)
    && read.selection.project === i.project
    && read.selection.role !== "StaticSkill"
    && read.selection.commit === i.target.template
    && read.selection.registryRevision === i.target.revision
    && read.selection.registryDigest === i.target.digest;
}

const installs = new Map<string, Installation>();
const installOf = (key: string): Installation => {
  const found = installs.get(key);
  if (found !== undefined) return found;
  const made = initialInstallation();
  installs.set(key, made);
  return made;
};

export const driver: Driver = {
  reset: () => installs.clear(),
  dispatch: (key, event: Event) => {
    const i = installOf(key);
    switch (event.type) {
      case "begin": {
        const orderOk = event.rollback
          ? i.active.revision > 0 && hasVersion(i.versions, event.version)
          : event.version.revision >= i.active.revision;
        if (i.locked || !i.processAlive || hasVersion(i.riskVersions, event.version) || openAttempt(i) || i.attempt >= maxAttempt || !validVersion(event.version) || !installableHere(i, event.observation) || !orderOk) {
          return "refused";
        }
        const generated = createInstallCommand({
          artifactOrigin: `https://slop.cash/projects/p${i.project}`,
          skillsRoot: "$HOME/.agents/skills",
          skillName: generatedSkillName("contributor", `p${i.project}`),
          skillRepositoryPath: templatePaths.contributor,
          authority: productionAuthority,
        });
        if (generated.kind !== "text") throw new Error(`installer command refused valid project: ${generated.message}`);
        installs.set(key, {
          ...i,
          phase: "Downloading",
          locked: true,
          wrapperAlive: true,
          attempt: i.attempt + 1,
          target: event.version,
          explicitRollback: event.rollback,
          explicitTemplate: event.explicitTemplate,
          old: i.active,
          admitted: false,
          cleared: true,
          inspection: "NotInspected",
          readback: false,
          committed: false,
          sameBytes: false,
          primary: "NoError",
          cleanupFailed: false,
          output: "NoOutput",
          delivered: false,
        });
        return "accepted";
      }
      case "download": {
        if (i.phase !== "Downloading" || !i.locked || !i.processAlive || !readMatches(i, event.read)) return "refused";
        installs.set(key, {
          ...i,
          phase: "Verifying",
          admitted: true,
          workRoots: i.explicitRollback ? i.workRoots : [...i.workRoots, i.attempt],
          stagedCandidates: i.explicitRollback ? i.stagedCandidates : [...i.stagedCandidates, i.attempt],
        });
        return "accepted";
      }
      case "inspectRisk": {
        if (i.phase !== "Verifying" || !i.processAlive || !i.admitted || event.finding === "NotInspected" || i.inspection === "InspectClear") return "refused";
        if (event.finding === "RiskReported") {
          installs.set(key, {
            ...i,
            phase: afterWork(i),
            inspection: "RiskReported",
            riskVersions: hasVersion(i.riskVersions, i.target) ? i.riskVersions : [...i.riskVersions, i.target],
            primary: "RiskStop",
          });
        } else {
          installs.set(key, { ...i, inspection: event.finding });
        }
        return "accepted";
      }
      case "verify": {
        if (i.phase !== "Verifying" || !i.locked || !i.processAlive || !i.admitted || !permitted(i, event.observation)) return "refused";
        if (event.sameBytes && !(i.active.revision > 0 && i.target.revision === i.active.revision)) return "refused";
        installs.set(key, { ...i, phase: "VerifiedBytes", cleared: true, sameBytes: event.sameBytes });
        return "accepted";
      }
      case "refuseClearance": {
        if (i.phase !== "Verifying" || !i.processAlive || event.observation.project !== i.project || installable(event.observation.view)) return "refused";
        installs.set(key, { ...i, phase: afterWork(i), cleared: false, primary: "BeforeCommitError" });
        return "accepted";
      }
      case "recordUnchanged": {
        if (i.phase !== "VerifiedBytes" || !i.processAlive || !unchanged(i)) return "refused";
        installs.set(key, { ...i, phase: afterWork(i), readback: true, output: "Unchanged", delivered: i.wrapperAlive });
        return "accepted";
      }
      case "retain": {
        if (i.phase !== "VerifiedBytes" || !i.processAlive || unchanged(i) || (i.explicitRollback && !hasVersion(i.versions, i.target))) return "refused";
        installs.set(key, hasVersion(i.versions, i.target)
          ? { ...i, phase: "Retained" }
          : { ...i, phase: "Retained", versions: [...i.versions, i.target], stagedCandidates: i.stagedCandidates.filter((id) => id !== i.attempt) });
        return "accepted";
      }
      case "prepareLink": {
        if (i.phase !== "Retained" || !i.locked || !i.processAlive) return "refused";
        installs.set(key, { ...i, phase: "LinkReady", temporaryLinks: [...i.temporaryLinks, i.attempt] });
        return "accepted";
      }
      case "commit": {
        if (i.phase !== "LinkReady" || !i.locked || !i.processAlive || !i.admitted || !i.cleared || !event.relativeLink || !event.atomicRename) return "refused";
        const kept = sameVersion(i.target, i.active);
        installs.set(key, {
          ...i,
          phase: "Committed",
          committed: true,
          active: i.target,
          local: kept ? i.local : "NotChecked",
          localVersion: kept ? i.localVersion : noVersion,
          temporaryLinks: i.temporaryLinks.filter((id) => id !== i.attempt),
        });
        return "accepted";
      }
      case "confirm": {
        if (i.phase !== "Committed" || !i.processAlive || !i.locked || !event.exactReadback) return "refused";
        installs.set(key, { ...i, phase: "ReadBack", readback: true });
        return "accepted";
      }
      case "emitActivation": {
        if (i.phase !== "ReadBack" || !i.processAlive) return "refused";
        installs.set(key, { ...i, phase: afterWork(i), output: "Activated", delivered: i.wrapperAlive });
        return "accepted";
      }
      case "recordFailure": {
        if (!i.processAlive || !(i.phase === "Downloading" || i.phase === "Verifying" || i.phase === "VerifiedBytes" || i.phase === "Retained" || i.phase === "LinkReady" || i.phase === "Committed")) {
          return "refused";
        }
        installs.set(key, {
          ...i,
          phase: afterWork(i),
          primary: i.committed ? "ReadbackError" : "BeforeCommitError",
          cleanupFailed: i.phase === "LinkReady" && !event.temporaryLinkRemoved,
          temporaryLinks: i.phase === "LinkReady" && event.temporaryLinkRemoved ? i.temporaryLinks.filter((id) => id !== i.attempt) : i.temporaryLinks,
        });
        return "accepted";
      }
      case "cleanup": {
        if (i.phase !== "Cleaning" || !i.processAlive || !i.workRoots.includes(i.attempt)) return "refused";
        installs.set(key, {
          ...i,
          phase: "Closing",
          primary: !event.succeeds && i.primary === "NoError" ? "CleanupError" : i.primary,
          cleanupFailed: i.cleanupFailed || !event.succeeds,
          workRoots: event.succeeds ? i.workRoots.filter((id) => id !== i.attempt) : i.workRoots,
          stagedCandidates: event.succeeds ? i.stagedCandidates.filter((id) => id !== i.attempt) : i.stagedCandidates,
        });
        return "accepted";
      }
      case "finish": {
        if (i.phase !== "Closing" || !i.processAlive) return "refused";
        installs.set(key, {
          ...i,
          phase: event.succeeds && i.primary === "NoError" ? "Complete" : "Failed",
          locked: false,
          primary: !event.succeeds && i.primary === "NoError" ? "LockReleaseError" : i.primary,
        });
        return "accepted";
      }
      case "wrapperDies": {
        if (!i.wrapperAlive || !openAttempt(i)) return "refused";
        installs.set(key, { ...i, wrapperAlive: false });
        return "accepted";
      }
      case "processDies": {
        if (!i.processAlive || !i.locked) return "refused";
        installs.set(key, { ...i, processAlive: false });
        return "accepted";
      }
      case "recoverProcess": {
        if (i.processAlive) return "refused";
        installs.set(key, {
          ...i,
          processAlive: true,
          locked: false,
          phase: "Failed",
          primary: i.primary === "NoError" ? "Interrupted" : i.primary,
        });
        return "accepted";
      }
      case "authorizeLocal": {
        if (openAttempt(i)) return "refused";
        const ok = i.active.revision > 0 && sameVersion(event.check.version, i.active) && event.check.provenance === "Committed" && event.check.completeTree && event.check.schemaValid;
        installs.set(key, ok
          ? { ...i, local: "LocalAuthorized", localVersion: event.check.version }
          : { ...i, local: "LocalRefused", localVersion: noVersion });
        return "accepted";
      }
    }
  },
  observe: (key) => installOf(key),
};

export const options: Options = { keys: ["installation"] };
