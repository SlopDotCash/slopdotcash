import { describe, expect, it } from "vitest";
import { ownerChangeOf } from "../src/program/manifest.ts";

describe("security owner change spelling reading", () => {
  it("reads a padded or capitalised effective status and funding policy as themselves", () => {
    const change = ownerChangeOf({ previous: undefined, next: { fundingPolicy: " After_Approval " }, effectiveStatus: " Open ", actorGithubId: "1", canManageContacts: true, splitApprover: false, fundsAvailable: true });
    expect(change.opening).toBe(true);
    expect(change.afterApproval).toBe(true);
    const closed = ownerChangeOf({ previous: undefined, next: {}, effectiveStatus: "closed", actorGithubId: "1", canManageContacts: true, splitApprover: false, fundsAvailable: true });
    expect(closed.opening).toBe(false);
    expect(closed.afterApproval).toBe(false);
  });
});
