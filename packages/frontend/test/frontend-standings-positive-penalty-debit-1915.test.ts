import { describe, expect, it } from "vitest";
import { standingHistory, type JournalRow } from "../src/screens/points/standings.ts";

const actor = { id: "U_1", login: "alice" };
const row = (key: string, category: string, amount: number): JournalRow => ({
  recordedAt: "2026-11-07T10:00:00.000Z",
  award: { key, actor, projectId: "slop", category, amount, occurredAt: "2026-11-07T10:00:00.000Z" },
});
const points = (penaltyAmount: number) =>
  standingHistory({
    generatedAt: "2026-11-17T00:00:00.000Z",
    revisions: [row("a1", "merged-pull-request", 30), row("p1", "slopbot-penalty", penaltyAmount)],
  }).entries[0]?.points;

describe("standings penalty debit", () => {
  it("does not add points for a penalty recorded with a positive amount", () => {
    expect(points(50)).toBe(30);
  });
  it("keeps an ordinary negative penalty unchanged", () => {
    expect(points(-50)).toBe(0);
    expect(points(-10)).toBe(20);
  });
});
