// spec/contributor/workflow.md, "Work selection records blockers, the project projection and live observation epochs"; spec/contributor/workflow.md, "Submission requires exact attribution and a fresh pre-submission read"
import type { Driver, Options } from "../../gen/contributor__workflow.conformance.ts";
import type { Contribution, Event, GitHubWrite, Identity, PolicyCheck, Tools } from "../../gen/contributor__workflow.ts";
import type { OpenedRun } from "../../gen/contributor__prOpened.ts";
import type { ProjectView } from "../../gen/frontend__projections.ts";
import type { Observation as IntakeObservation } from "../../gen/operations__intakeHealth.ts";
import type { ChangeType, EvidenceField } from "../../gen/slopbot__closure.ts";
import { requiredEvidenceRows } from "../../src/artifacts/policy.ts";
import { isDeclaredModelIdentifier, isExactClientIdentifier, isExactProviderIdentifier } from "../../src/client/identity/model.schema.ts";
import { IDENTITY_RECORD, validateIdentityRecord } from "../../src/client/identity/record.schema.ts";

const githubCollector = -1;
const standingService = -2;
const slopServer = -3;
const maxCount = 9_007_199_254_740_000;
const freshnessMs = 86_400_000;
const futureSkewMs = 300_000;
const noIdentity: Identity = { lowered: "", normalized: "", shaped: false };
const commonEvidence: ReadonlyArray<EvidenceField> = ["TestResults", "ProofOfChange"];

const initialContribution = (): Contribution => ({
  contributor: 1,
  project: 1,
  repository: "o/r",
  phase: "Browsing",
  stop: "NoStop",
  itemId: 0,
  blocker: "Clear",
  available: false,
  policyPermits: false,
  bounded: false,
  liveEpoch: 0,
  selectedEpoch: -1,
  submissionEpoch: -1,
  prNode: "",
  head: 0,
  inspection: "NotInspected",
  riskReported: false,
  cleanScan: 0,
  riskAtScan: -1,
  provider: noIdentity,
  model: noIdentity,
  client: noIdentity,
  attributionLine: false,
  usefulResult: false,
  testEvidence: false,
  banned: false,
  credited: false,
  closedBy: "NoCloser",
  standingEpoch: 0,
  closures: 0,
  reopenedByMaintainer: false,
  appeals: 0,
  changesRequested: false,
  runRecorded: false,
  evidence: "Undecided",
  traceReady: false,
  writes: [],
  refusedWrites: [],
  reviewer: 0,
  reviewerRecommendation: "",
  reviewCreditable: false,
  changeTypes: [],
  evidenceFields: [],
  guideRequiresScreenshots: false,
});

const collected = (view: ProjectView) => view.registered && !view.retired && !view.legacy && !view.paused && !view.flagged && !view.quarantined;
const policyPermits = (policy: PolicyCheck) => policy.approvedScope && policy.instructionsFollowed && policy.privateReportingRoute
  && policy.standardWorkflow && !policy.relatedPullOpen && policy.openPulls >= 0
  && (policy.verifiedTeamAccess || policy.verifiedMerges >= 10 || policy.openPulls < 50);
const active = (c: Contribution) => c.phase === "Selected" || c.phase === "Working" || c.phase === "Tested";
const submitted = (c: Contribution) => c.phase === "Submitted" || c.phase === "Accepted" || c.phase === "Closed";
const eligible = (c: Contribution) => c.blocker === "Clear" && c.available && c.policyPermits && c.bounded;
const permitted = (c: Contribution) => eligible(c) && c.inspection === "InspectClear" && !c.riskReported;

function exactAttribution(provider: Identity, model: Identity, client: Identity): boolean {
  return provider.shaped && provider.normalized !== "" && isExactProviderIdentifier(provider.lowered)
    && model.shaped && model.normalized !== "" && isDeclaredModelIdentifier(model.lowered)
    && client.shaped && client.normalized !== "" && isExactClientIdentifier(client.lowered);
}

const attributed = (c: Contribution) => exactAttribution(c.provider, c.model, c.client) && c.attributionLine;

function requiredEvidenceFor(types: ReadonlyArray<ChangeType>, guideScreenshots: boolean): ReadonlyArray<EvidenceField> {
  const needed: EvidenceField[] = [...commonEvidence];
  if (types.includes("NonUi")) needed.push("RuntimeLogs");
  if (types.includes("Ui")) needed.push("UiVideo");
  if (types.includes("Ui") && guideScreenshots) needed.push("UiScreenshots");
  if (types.includes("Performance")) needed.push("Benchmarks");
  if (types.includes("Hardware")) needed.push("OnDeviceTesting");
  return needed;
}

function evidenceComplete(c: Contribution): boolean {
  const validTypes = c.changeTypes.length > 0 && (!c.changeTypes.includes("Docs") || c.changeTypes.length === 1);
  return validTypes && requiredEvidenceFor(c.changeTypes, c.guideRequiresScreenshots).every((field) => c.evidenceFields.includes(field));
}

function permittedWrite(kind: GitHubWrite, tools: Tools): boolean {
  return kind === "PushBranch"
    || (kind === "StarRepository" && tools === "BrowserOrComputerUse")
    || (kind === "ForkRepository" && (tools === "BrowserOrComputerUse" || tools === "ShellWithUserApproval"));
}

function intakeReadyAt(intake: IntakeObservation, checkedAt: number): boolean {
  return intake.tag === "Observed" && intake.enabled && intake.verifiedAt >= 0 && checkedAt >= 0
    && checkedAt - intake.verifiedAt <= freshnessMs && intake.verifiedAt - checkedAt <= futureSkewMs;
}

function openedValid(opened: OpenedRun, c: Contribution): boolean {
  const reg = opened.serverRun !== "";
  const identityOk = (reg === (opened.actor > 0)) && (reg === (opened.prNode !== "")) && (reg === (opened.project > 0))
    && (!(opened.events.length > 0 || opened.finalized) || reg);
  const timedOk = opened.events.every((at) => at > 0);
  const proof = c.contributor > 0 && c.prNode !== "" && opened.actor === c.contributor && opened.project === c.project
    && opened.repository === c.repository && opened.prNode === c.prNode && opened.events.length > 0;
  return identityOk && timedOk && proof;
}

const union = <T extends string>(list: ReadonlyArray<T>, extra: ReadonlyArray<T>): T[] => [...new Set([...list, ...extra])].sort();

const normalizedView = (c: Contribution): Contribution => ({
  ...c,
  changeTypes: [...new Set(c.changeTypes)].sort(),
  evidenceFields: [...new Set(c.evidenceFields)].sort(),
});

const identityVerified = validateIdentityRecord(IDENTITY_RECORD);
if (identityVerified.kind !== "valid" || requiredEvidenceRows.length === 0) {
  throw new Error("identity record or evidence row policy is invalid");
}

const states = new Map<string, Contribution>();
const stateOf = (key: string): Contribution => {
  const found = states.get(key);
  if (found !== undefined) return found;
  const made = initialContribution();
  states.set(key, made);
  return made;
};

export const driver: Driver = {
  reset: () => states.clear(),
  dispatch: (key, event: Event, by) => {
    const sender = Number(by);
    const c = stateOf(key);
    switch (event.type) {
      case "observe": {
        if (sender !== c.contributor || event.observation.itemId <= 0) return "refused";
        if (c.phase !== "Browsing" && !(active(c) && event.observation.itemId === c.itemId)) return "refused";
        const avail = collected(event.observation.view);
        states.set(key, {
          ...c,
          itemId: event.observation.itemId,
          blocker: event.observation.blocker,
          available: avail,
          policyPermits: policyPermits(event.observation.policy),
          bounded: event.observation.bounded,
          liveEpoch: c.liveEpoch + 1,
          cleanScan: event.observation.cleanScan > c.cleanScan ? event.observation.cleanScan : c.cleanScan,
          riskReported: c.riskReported && event.observation.cleanScan <= c.riskAtScan,
          phase: active(c) && !avail ? "Stopped" : c.phase,
          stop: active(c) && !avail ? "ProjectUnavailable" : c.stop,
          selectedEpoch: c.phase === "Selected" ? c.liveEpoch + 1 : c.selectedEpoch,
        });
        return "accepted";
      }
      case "selectWork": {
        if (sender !== c.contributor || c.phase !== "Browsing" || c.itemId <= 0 || c.liveEpoch <= 0 || !eligible(c) || c.banned || c.riskReported) return "refused";
        states.set(key, { ...c, phase: "Selected", selectedEpoch: c.liveEpoch, inspection: "NotInspected" });
        return "accepted";
      }
      case "beginWork": {
        if (sender !== c.contributor || c.phase !== "Selected" || c.selectedEpoch !== c.liveEpoch || !permitted(c) || c.banned) return "refused";
        states.set(key, { ...c, phase: "Working" });
        return "accepted";
      }
      case "recordTests": {
        if (sender !== c.contributor || c.phase !== "Working" || !c.available || !event.usefulResult || !event.testEvidence) return "refused";
        states.set(key, { ...c, phase: "Tested", usefulResult: true, testEvidence: true, evidenceFields: union(c.evidenceFields, commonEvidence) });
        return "accepted";
      }
      case "abandon": {
        if (sender !== c.contributor || (!active(c) && c.phase !== "Stopped")) return "refused";
        states.set(key, {
          ...initialContribution(),
          contributor: c.contributor,
          project: c.project,
          repository: c.repository,
          banned: c.banned,
          standingEpoch: c.standingEpoch,
          writes: c.writes,
          refusedWrites: c.refusedWrites,
          liveEpoch: c.liveEpoch,
          riskReported: c.riskReported,
          cleanScan: c.cleanScan,
          riskAtScan: c.riskAtScan,
        });
        return "accepted";
      }
      case "inspectRisk": {
        if (sender !== c.contributor || c.phase !== "Selected" || event.finding === "NotInspected") return "refused";
        states.set(key, event.finding === "RiskReported"
          ? { ...c, phase: "Stopped", stop: "RiskFound", inspection: "RiskReported", riskReported: true, riskAtScan: c.cleanScan }
          : { ...c, inspection: event.finding });
        return "accepted";
      }
      case "reportRisk": {
        if (sender !== c.contributor || !active(c)) return "refused";
        states.set(key, { ...c, phase: "Stopped", stop: "RiskFound", inspection: "RiskReported", riskReported: true, riskAtScan: c.cleanScan });
        return "accepted";
      }
      case "agentWrite": {
        if (sender !== c.contributor) return "refused";
        states.set(key, permittedWrite(event.kind, event.tools)
          ? { ...c, writes: [...c.writes, event.kind] }
          : { ...c, refusedWrites: [...c.refusedWrites, event.kind] });
        return "accepted";
      }
      case "setAttribution": {
        if (sender !== c.contributor || (!active(c) && c.phase !== "Browsing") || !exactAttribution(event.provider, event.model, event.client) || !event.lineOnce) {
          return "refused";
        }
        states.set(key, { ...c, provider: event.provider, model: event.model, client: event.client, attributionLine: event.lineOnce });
        return "accepted";
      }
      case "confirmSubmissionRead": {
        if (sender !== c.contributor || c.phase !== "Tested" || c.liveEpoch <= c.selectedEpoch || !permitted(c)) return "refused";
        states.set(key, { ...c, submissionEpoch: c.liveEpoch });
        return "accepted";
      }
      case "submit": {
        if (sender !== c.contributor || c.phase !== "Tested" || event.prNode === "" || c.submissionEpoch !== c.liveEpoch || c.submissionEpoch <= c.selectedEpoch || !permitted(c) || !c.usefulResult || !c.testEvidence || !attributed(c) || !evidenceComplete(c)) {
          return "refused";
        }
        states.set(key, { ...c, phase: "Submitted", prNode: event.prNode, head: 1 });
        return "accepted";
      }
      case "readContributionGuide": {
        if (sender !== c.contributor || !active(c)) return "refused";
        states.set(key, { ...c, guideRequiresScreenshots: event.requiresScreenshots });
        return "accepted";
      }
      case "declareChangeType": {
        if (sender !== c.contributor || c.phase !== "Tested" || c.changeTypes.includes(event.changeType) || c.changeTypes.includes("Docs") || (event.changeType === "Docs" && c.changeTypes.length > 0)) {
          return "refused";
        }
        states.set(key, { ...c, changeTypes: union(c.changeTypes, [event.changeType]) });
        return "accepted";
      }
      case "recordEvidenceField": {
        if (sender !== c.contributor || c.phase !== "Tested" || c.evidenceFields.includes(event.evidenceField)) return "refused";
        states.set(key, { ...c, evidenceFields: union(c.evidenceFields, [event.evidenceField]) });
        return "accepted";
      }
      case "observeEvidence": {
        if (sender !== c.contributor || event.checkedAt < 0) return "refused";
        states.set(key, { ...c, evidence: event.decision, traceReady: intakeReadyAt(event.intake, event.checkedAt) });
        return "accepted";
      }
      case "observeStanding": {
        if (sender !== standingService || event.actor !== c.contributor || event.epoch <= c.standingEpoch) return "refused";
        states.set(key, { ...c, banned: event.banned, standingEpoch: event.epoch });
        return "accepted";
      }
      case "requestChanges": {
        if (sender !== githubCollector || c.phase !== "Submitted") return "refused";
        states.set(key, { ...c, changesRequested: true });
        return "accepted";
      }
      case "pushUpdate": {
        if (sender !== c.contributor || c.phase !== "Submitted" || !event.testEvidence || c.head >= maxCount) return "refused";
        states.set(key, { ...c, head: c.head + 1, changesRequested: false });
        return "accepted";
      }
      case "recordMerge": {
        if (sender !== githubCollector || c.phase !== "Submitted") return "refused";
        states.set(key, { ...c, phase: "Accepted", credited: !c.banned && collected(event.view) });
        return "accepted";
      }
      case "recordClose": {
        if (sender !== githubCollector || c.phase !== "Submitted" || event.closer === "NoCloser" || c.closures >= maxCount) return "refused";
        states.set(key, { ...c, phase: "Closed", closedBy: event.closer, closures: c.closures + 1, reopenedByMaintainer: false });
        return "accepted";
      }
      case "reopen": {
        if (sender !== githubCollector || c.phase !== "Closed") return "refused";
        states.set(key, { ...c, phase: "Submitted", closedBy: "NoCloser", reopenedByMaintainer: event.byMaintainer });
        return "accepted";
      }
      case "appeal": {
        if (sender !== c.contributor || c.phase !== "Closed" || c.closedBy !== "SlopbotClose" || c.appeals >= maxCount) return "refused";
        states.set(key, { ...c, appeals: c.appeals + 1 });
        return "accepted";
      }
      case "recordRun": {
        if (sender !== slopServer || !submitted(c) || !openedValid(event.opened, c)) return "refused";
        states.set(key, { ...c, runRecorded: true });
        return "accepted";
      }
      case "review": {
        if (c.phase !== "Submitted" || sender <= 0 || event.recommendation === "" || !event.checksComplete || event.footer.provider === "" || event.footer.model === "" || event.footer.client === "") {
          return "refused";
        }
        states.set(key, { ...c, reviewer: sender, reviewerRecommendation: event.recommendation, reviewCreditable: sender !== c.contributor });
        return "accepted";
      }
    }
  },
  observe: (key) => normalizedView(stateOf(key)),
};

export const options: Options = { keys: ["workflow"], view: normalizedView };
