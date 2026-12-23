// spec/security/program.md, "Receipt terms come only from the open published revision"
import { describe, expect, it } from "vitest";
import { securityBountyStatusAt } from "../src/kernels/rewardSummary.ts";
const statusOf = (status: string, closesAt: string | null) =>
  securityBountyStatusAt({ status, closesAt } as unknown as Parameters<typeof securityBountyStatusAt>[0], Date.parse("2026-12-23T00:00:00Z"));
describe("security bounty status recording spelling", () => {
  it("closes a padded bounty the same as an ordinary one", () => {
    expect(statusOf(" Open ", " 2026-12-01T00:00:00Z ")).toBe("closed");
    expect(statusOf("PENDING_APPROVAL", null)).toBe("pending-approval");
    expect(statusOf(" Paused ", "2026-12-01T00:00:00Z")).toBe("paused");
  });
  it("still reads an ordinary bounty as before", () => {
    expect(statusOf("open", "2026-12-01T00:00:00Z")).toBe("closed");
    expect(statusOf("open", "2027-01-01T00:00:00Z")).toBe("open");
    expect(statusOf("open", null)).toBe("open");
    expect(statusOf("closed", null)).toBe("closed");
  });
});
