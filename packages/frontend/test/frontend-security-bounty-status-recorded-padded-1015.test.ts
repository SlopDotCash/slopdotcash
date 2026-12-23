// spec/security/program.md, "Receipt terms come only from the open published revision"
import { describe, expect, it } from "vitest";
import { securityBountyStatusAt, type SecurityBounty } from "../src/kernels/rewardSummary.ts";
const nowMs = Date.parse("2026-12-23T03:00:00.000Z");
const statusOf = (status: string, closesAt?: string | null) =>
  securityBountyStatusAt({ status: status as SecurityBounty["status"], closesAt }, nowMs);
describe("security bounty status recording spelling", () => {
  it("names a padded bounty status the same as an ordinary one", () => {
    expect(statusOf(" Open ", " 2026-12-24T00:00:00.000Z ")).toBe("open");
    expect(statusOf(" Open ", "2026-12-22T00:00:00.000Z")).toBe("closed");
    expect(statusOf(" Pending_Approval ")).toBe("pending-approval");
    expect(statusOf(" PAUSED ")).toBe("paused");
  });
  it("still names an ordinary bounty status as before", () => {
    expect(statusOf("open", "2026-12-24T00:00:00.000Z")).toBe("open");
    expect(statusOf("open", "2026-12-22T00:00:00.000Z")).toBe("closed");
    expect(statusOf("open")).toBe("open");
    expect(statusOf("closed", "2026-12-24T00:00:00.000Z")).toBe("closed");
    expect(statusOf("draft")).toBe("draft");
  });
});
