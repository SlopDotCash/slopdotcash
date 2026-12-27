// spec/frontend/recordPages.md, "An archived pool that was never approved awaits the owner's close-out unless it committed nothing"
import { describe, expect, it } from "vitest";
import { poolState } from "../src/screens/public/RecordPage.tsx";
import type { RecordCyclePool } from "../src/reads/record.vibe";

const pool = (reviewEndsAt: string | null): RecordCyclePool => ({
  projectId: "p1",
  month: "2027-02",
  files: ["proposal.json", "transactions.json"],
  status: "review",
  generatedAt: "2027-02-01T00:00:00.000Z",
  approvedAt: null,
  reviewEndsAt,
  capUsdc: 1000,
  contributors: [],
  settlement: null,
} as unknown as RecordCyclePool);

describe("poolState record review end calendar day", () => {
  const now = Date.parse("2027-03-10T00:00:00.000Z");

  it("does not read a review end on a nonexistent day as still open", () => {
    expect(poolState(pool("2027-02-30T00:00:00.000Z"), now)).not.toMatch(/under review/);
    expect(poolState(pool("2027-04-31T00:00:00.000Z"), now)).not.toMatch(/under review/);
    expect(poolState(pool("2027-02-29T00:00:00.000Z"), now)).not.toMatch(/under review/);
  });

  it("still reads an ordinary future review end and leap day 2024-02-29 as open", () => {
    expect(poolState(pool("2027-06-01T00:00:00.000Z"), now)).toMatch(/under review until/);
    expect(poolState(pool("2024-02-29T00:00:00.000Z"), Date.parse("2024-02-20T00:00:00.000Z"))).toMatch(/under review until/);
  });
});
