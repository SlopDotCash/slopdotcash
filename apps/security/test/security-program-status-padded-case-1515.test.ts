import { describe, expect, it } from "vitest";
import { programStatus } from "../src/program/manifest.ts";

describe("security program status spelling reading", () => {
  it("reads a padded, capitalised or underscored status as that status", () => {
    expect(programStatus({ status: "open" })).toBe("Open");
    expect(programStatus({ status: " Open " })).toBe("Open");
    expect(programStatus({ status: "PENDING_APPROVAL" })).toBe("PendingApproval");
    expect(programStatus({ status: " Paused " })).toBe("Paused");
    expect(programStatus({ status: "draft" })).toBe("Unpublished");
    expect(programStatus({ status: "unknown" })).toBe("Unpublished");
    expect(programStatus({})).toBe("Unpublished");
  });
});
