// spec/slopbot/humanChecks.md, "A request fixes its kind, its written steps or question, and the named environment of a device test"
import { describe, expect, it } from "vitest";
import { deadlineLabel, noticeText, phaseLabel } from "../src/screens/checks/text.ts";

describe("human check labels", () => {
  it("labels known phases and falls back for unknown ones", () => {
    expect(phaseLabel("Open")).toBe("Open");
    expect(phaseLabel("some-new-phase")).toBe("some-new-phase");
    expect(deadlineLabel("Open")).toBe("Offer ends");
    expect(noticeText("DepositNotAdmitted")).toContain("did not open the request");
  });

  it("does not resolve an unknown key through Object.prototype", () => {
    for (const key of ["constructor", "toString", "hasOwnProperty", "__proto__"]) {
      expect(phaseLabel(key)).toBe(key);
      expect(deadlineLabel(key)).toBeUndefined();
      expect(noticeText(key)).toBeUndefined();
    }
  });
});
