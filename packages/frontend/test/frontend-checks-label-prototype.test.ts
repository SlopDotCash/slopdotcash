// spec/slopbot/humanChecks.md, "A request fixes its kind, its written steps or question, and the named environment of a device test"
import { describe, expect, it } from "vitest";
import { deadlineLabel, noticeText, phaseLabel } from "../src/screens/checks/text.ts";

const citation = 'spec/slopbot/humanChecks.md, "A request fixes its kind, its written steps or question, and the named environment of a device test"';

describe("human check labels", () => {
  it(`a phase or notice naming an Object prototype member reads as unknown, not as the inherited value (${citation})`, () => {
    for (const probe of ["constructor", "__proto__", "toString", "hasOwnProperty", "valueOf"]) {
      expect(phaseLabel(probe)).toBe(probe);
      expect(deadlineLabel(probe)).toBeUndefined();
      expect(noticeText(probe)).toBeUndefined();
    }
  });

  it(`a known phase or notice keeps its label (${citation})`, () => {
    expect(phaseLabel("Open")).toBe("Open");
    expect(phaseLabel("Released")).toBe("Paid");
    expect(phaseLabel("Mystery")).toBe("Mystery");
    expect(deadlineLabel("Open")).toBe("Offer ends");
    expect(deadlineLabel("Released")).toBeUndefined();
    expect(noticeText("DisputeOpened")).toBe("The requester disputed this check.");
  });
});
