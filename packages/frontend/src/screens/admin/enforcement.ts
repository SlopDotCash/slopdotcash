// spec/security/enforcement.md, "A moderator quarantines a clear project or bans it, and decides a service ban"; spec/security/enforcement.md, "The steward, the listing account or a moderator files one open project appeal"; spec/backend/access.md, "A banned account keeps its appeal and an independent moderator decides it"
import type { StatusProps } from "@repo/ui";
import type { Enforcement } from "./projects.ts";

type Presentation = StatusProps["presentation"];

export type EnforcementAction = "quarantine" | "ban" | "request_reinstatement" | "reinstate" | "reinstate_accounts" | "deny_reinstatement";

const actionLabels: Readonly<Record<EnforcementAction, string>> = {
  quarantine: "Quarantine",
  ban: "Ban project",
  request_reinstatement: "Request reinstatement",
  reinstate: "Reinstate after review",
  reinstate_accounts: "Reinstate selected accounts",
  deny_reinstatement: "Deny reinstatement",
};

const resultLabels: Readonly<Record<string, string>> = {
  revision_appended: "Revision appended",
  revision_pending: "Revision pending",
  no_revision_needed: "No revision needed",
};

const appealLabels: Readonly<Record<string, string>> = {
  requested: "Reinstatement requested",
  granted: "Last appeal granted",
  denied: "Last appeal denied",
};

function recordedWord(value: string): string {
  return value.trim().toLowerCase();
}

/** @throws {never} */
export function isEnforcementAction(value: string): value is EnforcementAction {
  return Object.hasOwn(actionLabels, recordedWord(value));
}

/** @throws {never} */
export function actionLabel(action: string, decision: boolean): string {
  const recorded = recordedWord(action);
  if (!isEnforcementAction(recorded)) return action.trim();
  return recorded === "ban" && decision ? "Ban project and maintainer" : actionLabels[recorded];
}

/** @throws {never} */
export function resultLabel(result: string): string {
  const recorded = recordedWord(result);
  return Object.hasOwn(resultLabels, recorded) ? resultLabels[recorded] : result.trim();
}

/** @throws {never} */
export function appealLabel(appeal: string): string {
  const recorded = recordedWord(appeal);
  return Object.hasOwn(appealLabels, recorded) ? appealLabels[recorded] : appeal.trim();
}

/** @throws {never} */
export function stateLabel(state: string): string {
  const recorded = recordedWord(state);
  return recorded === "clear" ? "No restriction" : recorded === "quarantined" ? "Quarantined" : recorded === "banned" ? "Banned" : state.trim();
}

/** @throws {never} */
export function restrictionPresentation(state: string): Presentation {
  const recorded = recordedWord(state);
  return recorded === "clear" ? { tone: "Positive", icon: "Check", label: stateLabel(state) } : { tone: recorded === "banned" ? "Negative" : "Caution", icon: recorded === "banned" ? "Ban" : "Alert", label: stateLabel(state) };
}

/** @throws {never} */
export function availableActions(enforcement: Enforcement): ReadonlyArray<EnforcementAction> {
  const state = recordedWord(enforcement.state);
  const appeal = recordedWord(enforcement.appeal ?? "");
  const projectAppeal = recordedWord(enforcement.projectAppeal ?? "") === "requested";
  const accountActions: ReadonlyArray<EnforcementAction> = enforcement.bannedMaintainers.length > 0 ? (appeal === "requested" ? ["reinstate_accounts"] : ["request_reinstatement"]) : [];
  if (state === "clear") return [...accountActions, "quarantine", "ban"];
  if (enforcement.decisionRequired) return projectAppeal ? ["ban", "reinstate"] : ["ban", "request_reinstatement"];
  const escalate: ReadonlyArray<EnforcementAction> = state === "quarantined" ? ["ban"] : [];
  const projectActions: ReadonlyArray<EnforcementAction> = [projectAppeal ? "reinstate" : "request_reinstatement", ...(appeal === "requested" ? (["deny_reinstatement"] as const) : [])];
  return [...new Set([...accountActions, ...escalate, ...projectActions])];
}

/** @throws {never} */
export function namesAccounts(action: EnforcementAction, decisionRequired: boolean): boolean {
  const recorded = recordedWord(action);
  return (recorded === "ban" && decisionRequired) || recorded === "reinstate_accounts";
}

/** @throws {never} */
export function isWebLink(reference: string): boolean {
  return /^https?:\/\//iu.test(reference);
}
