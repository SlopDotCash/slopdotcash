// spec/contributor/skillAuthority.md, "Only the exact GitHub API authority receives the optional credential"; spec/contributor/skillAuthority.md, "A contributor also needs a fresh installable observation of the exact project"
import { isDeepStrictEqual } from "node:util";
import type { Driver, Options } from "../../gen/contributor__skillAuthority.conformance.ts";
import type { Authority, ByteCheck, Event, Issue, Selection, SkillRead } from "../../gen/contributor__skillAuthority.ts";
import type { ProjectView } from "../../gen/frontend__projections.ts";
import { templatePaths } from "../../src/render/fields.ts";
import { createInstallCommand, productionAuthority as installerProduction } from "../../src/render/installerProgram.ts";
import { validGitSha } from "../../src/runs/validation.ts";

const noTemplate = { commit: "", rules: [] as string[] };
const noRevision = { digest: "", notes: [] as { text: string; crosses: string }[] };
const unchecked: ByteCheck = {
  commit: "",
  provenance: "MissingProvenance",
  completeFiles: false,
  matchingBlobs: false,
  template: noTemplate,
  revision: noRevision,
  downloaded: { templateCommit: "", revisionDigest: "", rules: [], notes: [] },
};
const noSelection: Selection = { role: "ContributorSkill", project: 0, commit: "", registryRevision: 0, registryDigest: "" };
const initialRead = (): SkillRead => ({
  selection: noSelection,
  transport: "NewObject",
  attempts: 0,
  source: "OtherOrigin",
  checked: unchecked,
  projectOpen: false,
  projectFresh: false,
  refusal: "InvalidAuthority",
});

function isProductionAuthority(authority: Authority): boolean {
  return authority === "CanonicalApi" || authority === "Registry" || authority === "RawFiles" || authority === "Archive";
}

function validSelection(selection: Selection): boolean {
  if (selection.commit === "" || !validGitSha(selection.commit)) return false;
  if (selection.role === "StaticSkill") {
    return selection.registryDigest === "" && selection.registryRevision === 0 && selection.project === 0;
  }
  return selection.registryDigest !== "" && selection.registryRevision > 0 && selection.project > 0;
}

function transient(issue: Issue): boolean {
  return issue === "Timeout" || issue === "ConnectionReset" || issue === "AbruptTlsEnd" || issue === "ServerError";
}

function installable(view: ProjectView): boolean {
  return view.registered && !view.retired && !view.legacy && !view.paused && !view.flagged && !view.quarantined && view.cleared && view.skillFields;
}

function rendersApproved(checked: ByteCheck, selection: Selection): boolean {
  const expected = {
    templateCommit: checked.template.commit,
    revisionDigest: checked.revision.digest,
    rules: checked.template.rules,
    notes: checked.revision.notes,
  };
  return checked.template.commit === selection.commit
    && checked.revision.digest === selection.registryDigest
    && isDeepStrictEqual(checked.downloaded, expected);
}

function bytesAdmitted(s: SkillRead): boolean {
  return validSelection(s.selection)
    && s.checked.commit === s.selection.commit
    && s.checked.provenance === "Committed"
    && s.checked.completeFiles
    && s.checked.matchingBlobs
    && isProductionAuthority(s.source)
    && (s.selection.role === "StaticSkill" || rendersApproved(s.checked, s.selection))
    && (s.selection.role !== "ContributorSkill" || (s.projectOpen && s.projectFresh));
}

function commandCheck(authority: Authority, role: Selection["role"]): boolean {
  const skillName = role === "ReviewerSkill" ? "review-widget-contributions" : "contribute-to-widget";
  const skillRepositoryPath = role === "ReviewerSkill" ? templatePaths.reviewer : templatePaths.contributor;
  const origin = authority === "InjectedFixture" ? "file:///tmp/fixture" : authority === "OtherOrigin" ? "http://evil.example" : "https://slop.cash/projects/widget";
  const result = createInstallCommand({
    artifactOrigin: origin,
    skillsRoot: "$HOME/.agents/skills",
    skillName,
    skillRepositoryPath,
    authority: installerProduction,
  });
  return result.kind === "text";
}

const reads = new Map<string, SkillRead>();
const readOf = (key: string): SkillRead => {
  const found = reads.get(key);
  if (found !== undefined) return found;
  const made = initialRead();
  reads.set(key, made);
  return made;
};

export const driver: Driver = {
  reset: () => reads.clear(),
  dispatch: (key, event: Event) => {
    const s = readOf(key);
    switch (event.type) {
      case "selectRole": {
        if (s.transport !== "NewObject" || s.attempts !== 0 || !validSelection(event.selection)) return "refused";
        reads.set(key, { ...s, selection: event.selection });
        return "accepted";
      }
      case "fetch": {
        if ((s.transport !== "NewObject" && s.transport !== "Retry") || s.attempts >= 3 || !validSelection(s.selection)) return "refused";
        if (s.transport === "Retry" && event.authority !== s.source) return "refused";
        const allowed = event.sameAuthority && isProductionAuthority(event.authority) && commandCheck(event.authority, s.selection.role);
        reads.set(key, allowed
          ? { ...s, transport: "Reading", attempts: s.attempts + 1, source: event.authority }
          : { ...s, transport: "Refused", source: event.authority, refusal: "InvalidAuthority" });
        return "accepted";
      }
      case "rejectRead": {
        if (s.transport !== "Reading") return "refused";
        reads.set(key, transient(event.issue) && s.attempts < 3
          ? { ...s, transport: "Retry" }
          : { ...s, transport: "Refused", refusal: event.issue });
        return "accepted";
      }
      case "downloadComplete": {
        if (s.transport !== "Reading") return "refused";
        reads.set(key, { ...s, transport: "Downloaded", projectFresh: false });
        return "accepted";
      }
      case "compare": {
        if (s.transport !== "Downloaded") return "refused";
        reads.set(key, { ...s, checked: event.facts });
        return "accepted";
      }
      case "observeProject": {
        if (s.transport !== "Downloaded") return "refused";
        reads.set(key, { ...s, projectOpen: installable(event.view) && event.project === s.selection.project && event.project > 0, projectFresh: true });
        return "accepted";
      }
      case "admit": {
        if (s.transport !== "Downloaded" || !bytesAdmitted(s)) return "refused";
        reads.set(key, { ...s, transport: "Admitted" });
        return "accepted";
      }
      case "refuseBytes": {
        if (s.transport !== "Downloaded" || bytesAdmitted(s)) return "refused";
        reads.set(key, { ...s, transport: "Refused", refusal: "InvalidBytes" });
        return "accepted";
      }
    }
  },
  observe: (key) => readOf(key),
};

export const options: Options = { keys: ["authority"] };
