// spec/security/program.md, "Receipt terms come only from the open published revision"
import { describe, expect, it } from "vitest";
import { securityBountyStatusAt } from "../src/kernels/rewardSummary.ts";
const nowMs = Date.parse("2026-12-23T12:00:00Z");
const statusOf = (status: string, closesAt: string | null) =>
  securityBountyStatusAt({ status, closesAt } as unknown as Parameters<typeof securityBountyStatusAt>[0], nowMs);
describe("security bounty status recording spelling", () => {
  it("closes a padded open bounty the same as an ordinary one", () => {
    expect(statusOf(" Open ", "2026-12-01T00:00:00Z")).toBe("closed");
    expect(statusOf("OPEN", "2026-12-01T00:00:00Z")).toBe("closed");
    expect(statusOf(" Open ", "2999-01-01T00:00:00Z")).toBe("open");
    expect(statusOf(" Pending Approval ", "2026-12-01T00:00:00Z")).toBe("pending-approval");
  });
  it("still reads an ordinary bounty as before", () => {
    expect(statusOf("open", "2026-12-01T00:00:00Z")).toBe("closed");
    expect(statusOf("open", "2999-01-01T00:00:00Z")).toBe("open");
    expect(statusOf("open", null)).toBe("open");
    expect(statusOf("paused", "2026-12-01T00:00:00Z")).toBe("paused");
    expect(statusOf("draft", "2026-12-01T00:00:00Z")).toBe("draft");
  });
});
