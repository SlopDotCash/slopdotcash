// spec/security/enforcement.md, "A moderator quarantines a clear project or bans it, and decides a service ban"
import { describe, expect, it } from "vitest";
import { availableActions } from "../src/screens/admin/enforcement.ts";
import { clearEnforcement } from "../src/screens/admin/fixtures.ts";

describe("admin enforcement actions", () => {
  it("offers no project action for a state that is neither clear, quarantined nor banned", () => {
    for (const state of ["suspended", "Clear", "pending", ""]) {
      expect(availableActions({ ...clearEnforcement, state })).toEqual([]);
      expect(availableActions({ ...clearEnforcement, state, decisionRequired: true })).toEqual([]);
      expect(availableActions({ ...clearEnforcement, state, appeal: "requested" })).toEqual([]);
    }
  });

  it("keeps the actions of the known states", () => {
    expect(availableActions(clearEnforcement)).toEqual(["quarantine", "ban"]);
    expect(availableActions({ ...clearEnforcement, state: "quarantined" })).toEqual(["ban", "request_reinstatement"]);
    expect(availableActions({ ...clearEnforcement, state: "banned", appeal: "requested" })).toEqual(["request_reinstatement", "deny_reinstatement"]);
  });
});
