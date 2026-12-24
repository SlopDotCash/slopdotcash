// spec/security/program.md, "Receipt terms come only from the open published revision"
import { describe, expect, it } from "vitest";
import { programStatus } from "../src/program/manifest.ts";

describe("a program status recorded padded or in capitals", () => {
  it("still reads as that status", () => {
    expect(programStatus({ status: " Open " })).toBe("Open");
    expect(programStatus({ status: "PAUSED" })).toBe("Paused");
    expect(programStatus({ status: " Pending-Approval " })).toBe("PendingApproval");
  });

  it("still reads plain, unknown and missing statuses as before", () => {
    expect(programStatus({ status: "open" })).toBe("Open");
    expect(programStatus({ status: "draft" })).toBe("Unpublished");
    expect(programStatus({ status: "archived" })).toBe("Unpublished");
    expect(programStatus({})).toBe("Unpublished");
    expect(programStatus(undefined)).toBe("Unpublished");
  });
});
