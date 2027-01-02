// spec/frontend/recordPages.md, "Story: Read the public record and published payout receipts without mistaking failure for an empty record"
import { describe, expect, it } from "vitest";
import { poolState } from "../src/screens/public/RecordPage.tsx";
import type { RecordCyclePool } from "../src/reads/record.vibe";

function pool(reviewEndsAt: string | null): RecordCyclePool {
  return {
    projectId: "octo/engine",
    month: "2027-02",
    files: ["proposal.json"],
    status: "open",
    generatedAt: "2027-02-01T00:00:00.000Z",
    approvedAt: null,
    reviewEndsAt,
    capUsdc: null,
    contributors: 0,
    settlement: null,
  } as unknown as RecordCyclePool;
}

describe("poolState refuses a review end on a day that does not exist", () => {
  it("does not show a nonexistent-day review end as still open", () => {
    const now = Date.parse("2027-03-01T00:00:00.000Z");
    for (const reviewEndsAt of ["2027-02-30T00:00:00.000Z", "2027-04-31T12:00:00.000Z", "2027-02-29T00:00:00.000Z"]) {
      expect(poolState(pool(reviewEndsAt), now)).not.toContain("under review");
    }
  });

  it("still shows an ordinary future review end and a leap-day review end as open", () => {
    expect(poolState(pool("2027-03-05T00:00:00.000Z"), Date.parse("2027-03-01T00:00:00.000Z"))).toContain("under review");
    expect(poolState(pool("2024-02-29T00:00:00.000Z"), Date.parse("2024-02-01T00:00:00.000Z"))).toContain("under review");
  });
});
