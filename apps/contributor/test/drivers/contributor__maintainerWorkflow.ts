// spec/contributor/maintainerWorkflow.md, "The session works on one requested task and one repository matched by its permanent ID"; spec/contributor/maintainerWorkflow.md, "Each sensitive action needs its own permission, freshly checked for the current account"
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { repoRoot } from "@repo/platform/testing/paths";
import type { Driver, Options } from "../../gen/contributor__maintainerWorkflow.conformance.ts";
import type { Decision, Event, MaintainerSession, MaintainerTask, Permission, RepoAction, SiteAction } from "../../gen/contributor__maintainerWorkflow.ts";
import { removeRoot, scriptRoot } from "../support/scripts/fixture.ts";

interface LiveReport {
  recheckReviewEpochCandidate(candidate: { readonly number: number; readonly headSha: string }, currentHeadSha: string): { readonly publishable: boolean };
}

const sandbox = scriptRoot("maintainer-workflow-driver");
const live = (await import(sandbox.url)) as LiveReport;
const entrySkill = readFileSync(join(repoRoot, "skills", "slop", "SKILL.md"), "utf8");
const maintainerSkill = readFileSync(join(repoRoot, "skills", "slop-maintainer", "SKILL.md"), "utf8");
if (!entrySkill.includes("/maintain/SKILL.md") || !entrySkill.includes("/contribute/SKILL.md")) {
  throw new Error("skills/slop/SKILL.md missing contributor or maintainer entry routes");
}
if (!maintainerSkill.includes("GitHub CLI authentication is not a Slop session") || !maintainerSkill.includes("Never copy")) {
  throw new Error("skills/slop-maintainer/SKILL.md missing Slop browser session authority rules");
}

const user = 1;
const agent = 2;
const authorityService = -1;

const initialSession = (): MaintainerSession => ({
  phase: "Idle",
  task: "NoTask",
  repositoryId: 0,
  browser: false,
  accountEpoch: 0,
  verified: {} as Record<Permission, number>,
  slopSession: false,
  privateView: false,
  restricted: false,
  decisions: [],
  authorizedWrites: [],
  pending: "RunSetupCheck",
  uncertain: false,
  readBacks: 0,
  applied: [],
  prepared: [],
  repoWrites: [],
  refused: 0,
});

function siteServes(task: MaintainerTask, act: SiteAction): boolean {
  if (task === "AddOrResume") return act === "RunSetupCheck" || act === "PublishRevision";
  if (task === "MaintainRules") return act === "PublishRevision";
  if (task === "ManageCases") return act === "ReadCase" || act === "RecordDecision";
  if (task === "ManageRewards") return act === "AdjustAllocation" || act === "FinalizeAllocation" || act === "RecordDecision";
  if (task === "RemoveProject") return act === "RemoveListing";
  if (task === "CancelApplication") return act === "CancelPending";
  return false;
}

function repoServes(task: MaintainerTask, act: RepoAction): boolean {
  return act !== "SelfApprove" && (task === "ReviewIncoming" || task === "RepairCI" || task === "MaintainRules");
}

function requiredPermission(act: SiteAction): Permission {
  if (act === "ReadCase" || act === "RecordDecision") return "CaseAccess";
  if (act === "CancelPending") return "Applicant";
  return "Steward";
}

function holds(s: MaintainerSession, p: Permission): boolean {
  return (Object.hasOwn(s.verified, p) ? s.verified[p] : -1) === s.accountEpoch;
}

function mayAct(s: MaintainerSession, act: SiteAction, decision: Decision, ownRecord: boolean): boolean {
  return siteServes(s.task, act)
    && holds(s, requiredPermission(act))
    && s.slopSession
    && s.browser
    && (act !== "RecordDecision" || s.decisions.includes(decision))
    && !(ownRecord && (act === "AdjustAllocation" || act === "FinalizeAllocation"));
}

function repoPermitted(s: MaintainerSession, act: RepoAction): boolean {
  return repoServes(s.task, act)
    && holds(s, "RepoWrite")
    && ((act !== "MergePR" && act !== "ReleaseOrDeploy") || s.authorizedWrites.includes(act));
}

const sessions = new Map<string, MaintainerSession>();
const sessionOf = (key: string): MaintainerSession => {
  const found = sessions.get(key);
  if (found !== undefined) return found;
  const made = initialSession();
  sessions.set(key, made);
  return made;
};

export const driver: Driver & AsyncDisposable = {
  reset: () => sessions.clear(),
  dispatch: (key, event: Event, by) => {
    const sender = Number(by);
    const s = sessionOf(key);
    switch (event.type) {
      case "requestTask": {
        if (sender !== user || s.phase !== "Idle" || event.task === "NoTask") return "refused";
        sessions.set(key, {
          ...s,
          phase: "Resolving",
          task: event.task,
          browser: event.browser,
          slopSession: s.slopSession && event.browser,
          privateView: s.privateView && event.browser,
        });
        return "accepted";
      }
      case "resolveRepository": {
        if (sender !== agent || s.phase !== "Resolving") return "refused";
        sessions.set(key, event.ambiguous || event.repositoryId <= 0
          ? { ...s, phase: "Idle", task: "NoTask" }
          : { ...s, phase: "Working", repositoryId: event.repositoryId });
        return "accepted";
      }
      case "checkPermission": {
        if (sender !== authorityService || s.phase !== "Working") return "refused";
        const verified = { ...s.verified, [event.p]: event.granted ? s.accountEpoch : -1 } as Record<Permission, number>;
        sessions.set(key, {
          ...s,
          verified,
          privateView: s.privateView && (event.p !== "CaseAccess" || event.granted),
        });
        return "accepted";
      }
      case "confirmSession": {
        if (sender !== authorityService || s.phase !== "Working") return "refused";
        const counts = event.via === "SlopBrowserSession";
        sessions.set(key, { ...s, slopSession: counts && s.browser, privateView: s.privateView && counts && s.browser });
        return "accepted";
      }
      case "changeAccount": {
        if (sender !== authorityService) return "refused";
        sessions.set(key, { ...s, accountEpoch: s.accountEpoch + 1, slopSession: false, privateView: false });
        return "accepted";
      }
      case "observeRestriction": {
        if (sender !== authorityService) return "refused";
        sessions.set(key, { ...s, restricted: event.restricted });
        return "accepted";
      }
      case "giveDecision": {
        if (sender !== user || s.phase !== "Working" || event.d === "NoDecision") return "refused";
        sessions.set(key, { ...s, decisions: [...s.decisions, event.d] });
        return "accepted";
      }
      case "siteAct": {
        if (sender !== agent || s.phase !== "Working" || s.uncertain || !s.browser) return "refused";
        if (!mayAct(s, event.act, event.decision, event.ownRecord) || event.answer === "Refused") {
          sessions.set(key, { ...s, refused: s.refused + 1 });
        } else if (event.answer === "Uncertain") {
          sessions.set(key, { ...s, uncertain: true, pending: event.act });
        } else {
          sessions.set(key, { ...s, applied: [...s.applied, event.act], privateView: s.privateView || event.act === "ReadCase" });
        }
        return "accepted";
      }
      case "readBack": {
        if (sender !== agent || !s.uncertain) return "refused";
        sessions.set(key, {
          ...s,
          uncertain: false,
          readBacks: s.readBacks + 1,
          applied: event.wasApplied ? [...s.applied, s.pending] : s.applied,
          privateView: s.privateView || (event.wasApplied && s.pending === "ReadCase" && holds(s, "CaseAccess") && s.slopSession),
        });
        return "accepted";
      }
      case "prepare": {
        if (sender !== agent || s.phase !== "Working" || s.browser || !siteServes(s.task, event.act)) return "refused";
        sessions.set(key, { ...s, prepared: [...s.prepared, event.act] });
        return "accepted";
      }
      case "authorizeWrite": {
        if (sender !== user || (event.act !== "MergePR" && event.act !== "ReleaseOrDeploy")) return "refused";
        sessions.set(key, { ...s, authorizedWrites: [...s.authorizedWrites, event.act] });
        return "accepted";
      }
      case "repoWrite": {
        if (sender !== agent || s.phase !== "Working") return "refused";
        if (event.act === "PostReview" && !live.recheckReviewEpochCandidate({ number: 1, headSha: "a".repeat(40) }, "a".repeat(40)).publishable) {
          throw new Error("live-report.mjs refused a matching review head");
        }
        sessions.set(key, repoPermitted(s, event.act)
          ? { ...s, repoWrites: [...s.repoWrites, event.act] }
          : { ...s, refused: s.refused + 1 });
        return "accepted";
      }
      case "finish": {
        if (sender !== agent || s.phase !== "Working" || s.uncertain) return "refused";
        sessions.set(key, { ...s, phase: "Finished", privateView: false });
        return "accepted";
      }
    }
  },
  observe: (key) => sessionOf(key),
  [Symbol.asyncDispose]: () => {
    removeRoot(sandbox.root);
    return Promise.resolve();
  },
};

export const options: Options = { keys: ["maintainer"] };
