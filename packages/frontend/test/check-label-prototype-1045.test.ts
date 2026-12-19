// spec/slopbot/humanChecks.md, "A request fixes its kind, its written steps or question, and the named environment of a device test"
import { describe, expect, it } from "vitest";
import { deadlineLabel, noticeText, phaseLabel } from "../src/screens/checks/text.ts";

describe("human-check labels", () => {
  it("labels the known phases, deadlines and notices as before", () => {
    expect(phaseLabel("Claimed")).toBe("Claimed, waiting for assignment");
    expect(phaseLabel("Released")).toBe("Paid");
    expect(deadlineLabel("Open")).toBe("Offer ends");
    expect(noticeText("DisputeOpened")).toBe("The requester disputed this check.");
  });

  it("does not resolve an unknown name through Object.prototype", () => {
    for (const name of ["toString", "constructor", "hasOwnProperty", "__proto__"]) {
      expect(phaseLabel(name)).toBe(name);
      expect(deadlineLabel(name)).toBeUndefined();
      expect(noticeText(name)).toBeUndefined();
    }
    expect(phaseLabel("some-new-phase")).toBe("some-new-phase");
  });
});
