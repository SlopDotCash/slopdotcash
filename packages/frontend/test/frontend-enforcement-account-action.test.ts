import { describe, expect, it } from "vitest";
import { availableActions } from "../src/screens/admin/enforcement.ts";
describe("enforcement account action", () => {
  it("a decision-required project still offers its account reinstatement", () => {
    const base = { state: "quarantined", decisionRequired: true, projectAppeal: "none", appeal: "none", bannedMaintainers: ["maintainer"] };
    expect(availableActions(base as never)).toContain("request_reinstatement");
    expect(availableActions({ ...base, appeal: "requested" } as never)).toContain("reinstate_accounts");
    expect(availableActions({ ...base, decisionRequired: false, bannedMaintainers: [] } as never)).toEqual(["ban", "request_reinstatement"]);
  });
});
