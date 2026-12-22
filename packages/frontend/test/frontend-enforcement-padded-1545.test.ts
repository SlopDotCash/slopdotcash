// spec/security/enforcement.md, "A moderator quarantines a clear project or bans it, and decides a service ban"
import { describe, expect, it } from "vitest";
import { actionLabel, appealLabel, availableActions, isEnforcementAction, namesAccounts, restrictionPresentation, resultLabel, stateLabel } from "../src/screens/admin/enforcement.ts";

const enforcement = (pad: (value: string) => string) => ({
  state: pad("quarantined"), appeal: pad("requested"), projectAppeal: pad("requested"),
  bannedMaintainers: [], decisionRequired: false,
}) as never;
const padded = (value: string) => ` ${value} `;
const plain = (value: string) => value;

describe("enforcement recording spelling", () => {
  it("labels a padded action, result, appeal and state by their kind", () => {
    expect(isEnforcementAction(" Ban ")).toBe(true);
    expect(actionLabel(" Ban ", true)).toBe("Ban project and maintainer");
    expect(actionLabel(" Weird ", false)).toBe("Weird");
    expect(resultLabel(" Revision_Pending ")).toBe("Revision pending");
    expect(appealLabel(" Requested ")).toBe("Reinstatement requested");
    expect(stateLabel(" Clear ")).toBe("No restriction");
    expect(stateLabel(" Weird ")).toBe("Weird");
    expect(restrictionPresentation(" Banned ")).toEqual(restrictionPresentation("banned"));
    expect(namesAccounts(" Reinstate_Accounts " as never, false)).toBe(true);
  });

  it("offers the same actions for a padded enforcement as an ordinary one", () => {
    expect(availableActions(enforcement(padded))).toEqual(availableActions(enforcement(plain)));
    expect(availableActions(enforcement(plain))).toContain("ban");
    expect(availableActions(enforcement(plain))).toContain("deny_reinstatement");
    expect(availableActions({ state: " Clear ", appeal: "", projectAppeal: "", bannedMaintainers: [], decisionRequired: false } as never))
      .toEqual(["quarantine", "ban"]);
  });
});
