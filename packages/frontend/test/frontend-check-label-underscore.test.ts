// spec/slopbot/humanChecks.md, "A request fixes its kind, its written steps or question, and the named environment of a device test"; spec/slopbot/humanChecks.md, "A claim waits 24 hours for the requester to assign the claimer's wallet on chain, and the record follows only the chain"; spec/slopbot/humanChecks.md, "The fee follows only finalized contract events: revoke and expiry refund it whole, release and collection pay the split"
import { describe, expect, it } from "vitest";
import { deadlineLabel, kindLabel, noticeText, phaseLabel, verdictLabel } from "../src/screens/checks/text.ts";

describe("a human check recorded with underscores or in lowercase", () => {
  it("still shows its labels", () => {
    expect(kindLabel("change_review")).toBe("Change review");
    expect(kindLabel("manual-qa")).toBe("Manual QA");
    expect(kindLabel("ChangeReview")).toBe("Change review");
    expect(verdictLabel("ready_to_submit")).toBe("Ready to submit");
    expect(verdictLabel("NeedsChanges")).toBe("Needs changes");
    expect(phaseLabel("claimed")).toBe("Claimed, waiting for assignment");
    expect(phaseLabel("Claimed")).toBe("Claimed, waiting for assignment");
    expect(deadlineLabel("claimed")).toBe("Assignment due by");
    expect(noticeText("deposit_not_admitted")).toContain("did not open the request");
    expect(noticeText("DepositNotAdmitted")).toContain("did not open the request");
  });
  it("still reads an unknown word as itself", () => {
    expect(kindLabel("OtherThing")).toBe("OtherThing");
    expect(phaseLabel("Mystery")).toBe("Mystery");
    expect(deadlineLabel("released")).toBeUndefined();
    expect(noticeText("mystery_notice")).toBeUndefined();
  });
  it("matches nothing for a separator-less lowercase run", () => {
    expect(verdictLabel("readytosubmit")).toBe("readytosubmit");
    expect(kindLabel("changereview")).toBe("changereview");
    expect(noticeText("depositnotadmitted")).toBeUndefined();
    expect(verdictLabel("ready..to..submit")).toBe("ready..to..submit");
  });
  it("matches nothing for a punctuation-only value", () => {
    expect(kindLabel("---")).toBe("---");
    expect(phaseLabel("___")).toBe("___");
    expect(deadlineLabel("...")).toBeUndefined();
    expect(noticeText("!!!")).toBeUndefined();
  });
});
