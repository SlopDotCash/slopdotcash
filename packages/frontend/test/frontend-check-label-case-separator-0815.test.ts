import { describe, expect, it } from "vitest";
import { deadlineLabel, kindLabel, noticeText, phaseLabel, verdictLabel } from "../src/screens/checks/text.ts";

describe("check names in another case or with separators", () => {
  it("still reads as the label of the kind, verdict and phase", () => {
    expect(kindLabel("manual-qa")).toBe("Manual QA");
    expect(kindLabel("ManualQa")).toBe("Manual QA");
    expect(verdictLabel("needs_changes")).toBe("Needs changes");
    expect(verdictLabel("ReadyToSubmit")).toBe("Ready to submit");
    expect(phaseLabel("CLAIMED")).toBe("Claimed, waiting for assignment");
    expect(phaseLabel("Claimed")).toBe("Claimed, waiting for assignment");
    expect(deadlineLabel("assigned")).toBe("Delivery due by");
    expect(noticeText("dispute-opened")).toBe("A dispute was opened on this check.");
    expect(kindLabel("mystery")).toBe("mystery");
    expect(phaseLabel("constructor")).toBe("constructor");
    expect(deadlineLabel("constructor")).toBeUndefined();
  });
});
