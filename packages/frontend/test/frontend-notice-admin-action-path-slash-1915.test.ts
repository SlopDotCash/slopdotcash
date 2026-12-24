import { describe, expect, it } from "vitest";
import { noticePresentation } from "../src/projections/notices.ts";

const banned = (actionPath: string) =>
  noticePresentation({ kind: "project_banned", eventKey: "ban:1", subject: "owner/repo", actionPath, pointsDisputeReceipt: false });

describe("restricted notice action", () => {
  it("opens admin for a trailing-slash or padded admin path", () => {
    expect(banned("/admin/").action).toBe("Open admin");
    expect(banned(" /admin ").action).toBe("Open admin");
  });
  it("keeps the ordinary admin and project paths unchanged", () => {
    expect(banned("/admin").action).toBe("Open admin");
    expect(banned("/projects/owner/repo").action).toBe("Open project");
  });
});
