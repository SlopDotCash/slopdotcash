// spec/slopbot/humanChecks.md, "A request fixes its kind, its written steps or question, and the named environment of a device test"
import { describe, expect, it } from "vitest";
import { deadlineLabel, kindLabel, noticeText, phaseLabel, utcTime, verdictLabel } from "../src/screens/checks/text.ts";

describe("human check label recording spelling", () => {
  it("shows a padded check label the same as an ordinary one", () => {
    expect(kindLabel(" devicetest ")).toBe("Device test");
    expect(verdictLabel(" ReadyToSubmit ")).toBe("Ready to submit");
    expect(phaseLabel(" released ")).toBe("Paid");
    expect(deadlineLabel(" Claimed ")).toBe("Assignment due by");
    expect(noticeText(" deliverylanded ")).toContain("dispute window");
    expect(utcTime(" 2026-12-23T00:15:00Z ")).toBe(utcTime("2026-12-23T00:15:00Z"));
  });

  it("still shows an ordinary check label as before", () => {
    expect(kindLabel("ManualQa")).toBe("Manual QA");
    expect(phaseLabel("Open")).toBe("Open");
    expect(deadlineLabel("Released")).toBeUndefined();
    expect(noticeText("unknown")).toBeUndefined();
  });
});
