// spec/slopbot/humanChecks.md, "A request fixes its kind, its written steps or question, and the named environment of a device test"; spec/slopbot/humanChecks.md, "A claim waits 24 hours for the requester to assign the claimer's wallet on chain, and the record follows only the chain"; spec/slopbot/humanChecks.md, "The fee follows only finalized contract events: revoke and expiry refund it whole, release and collection pay the split"
import { describe, expect, it } from "vitest";
import { deadlineLabel, kindLabel, noticeText, phaseLabel, verdictLabel } from "../src/screens/checks/text.ts";

describe("check labels", () => {
  it("reads a padded kind, verdict, phase and notice as their labels", () => {
    expect(kindLabel(" ManualQa ")).toBe("Manual QA");
    expect(verdictLabel(" ReadyToSubmit ")).toBe("Ready to submit");
    expect(phaseLabel(" Open ")).toBe("Open");
    expect(deadlineLabel(" Claimed ")).toBe("Assignment due by");
    expect(noticeText(" CheckAssigned ")).toContain("assigned on chain");
  });

  it("still shows an unknown name, trimmed", () => {
    expect(kindLabel("ManualQa")).toBe("Manual QA");
    expect(kindLabel(" SomethingElse ")).toBe("SomethingElse");
    expect(phaseLabel("Later")).toBe("Later");
    expect(deadlineLabel("Later")).toBeUndefined();
  });
});
