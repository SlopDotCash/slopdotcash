// spec/security/cases.md, "Current technical approvers and triagers request information on the current report version"
import { describe, expect, it } from "vitest";
import { actionSpec, orderedActions } from "../src/screens/security/cases/actionSpec.ts";

describe("security action recording spelling", () => {
  it("offers a padded security action the same as an ordinary one", () => {
    expect(actionSpec(" Reject-Link ", {} as never)?.title).toBe("Reject this link");
    expect(orderedActions({ allowedActions: [" Reject-Link "] } as never, false)).toEqual(["reject-link"]);
  });

  it("still offers an ordinary security action as before", () => {
    expect(actionSpec("reject-link", {} as never)?.title).toBe("Reject this link");
    expect(actionSpec("not-an-action", {} as never)).toBeNull();
    expect(orderedActions({ allowedActions: ["reject-link", "not-an-action"] } as never, false)).toEqual(["reject-link"]);
  });
});
