// spec/backend/backlogRule.md, "The owner hears once before the rule starts, and once each time a project leaves rotation"
import { describe, expect, it } from "vitest";
import { noticePresentation } from "../src/projections/notices.ts";

const backlogNotice = (eventKey: string, subject: string) =>
  noticePresentation({ kind: "project_revision", eventKey, subject, actionPath: `/projects/${subject}/manage` });

describe("backlog notice presentation", () => {
  it("names only the out-of-rotation key as out of rotation", () => {
    expect(backlogNotice("backlog-rule:slop:out:dormant:2026-11-01T00:00:00Z", "slop")).toEqual({
      sender: "slop",
      title: "Out of rotation",
      action: "Open settings",
    });
    expect(backlogNotice("backlog-rule:slop:warn:2026-11-01T00:00:00Z", "slop").title).toBe("Backlog notice");
    expect(backlogNotice("backlog-rule:slop:preview", "slop").title).toBe("Backlog notice");
  });

  it("does not read a project id of out as the out-of-rotation marker", () => {
    expect(backlogNotice("backlog-rule:out:warn:2026-11-01T00:00:00Z", "out").title).toBe("Backlog notice");
    expect(backlogNotice("backlog-rule:out:preview", "out").title).toBe("Backlog notice");
    expect(backlogNotice("backlog-rule:out:out:dormant:none", "out").title).toBe("Out of rotation");
  });
});
