import { describe, expect, it } from "vitest";
import { standingHistory, type JournalRow } from "../src/screens/points/standings.ts";

const actor = { id: "U_1", login: "alice" };
const row = (key: string, occurredAt: string): JournalRow => ({
  recordedAt: occurredAt,
  award: { key, actor, projectId: "slop", category: "merged-pull-request", amount: 10, occurredAt },
});
const order = (rows: ReadonlyArray<JournalRow>) =>
  standingHistory({ generatedAt: "2026-12-17T00:00:00.000Z", revisions: rows }).members[0]?.awards.map((award) => award.occurredAt);

describe("standings awards order", () => {
  it("orders by instant when timestamps carry different offsets", () => {
    const offset = "2026-12-01T01:00:00+02:00";
    const later = "2026-11-30T23:30:00.000Z";
    expect(order([row("a1", offset), row("a2", later)])).toEqual([later, offset]);
  });
  it("keeps ordinary UTC timestamps in descending order", () => {
    const earlier = "2026-11-30T22:00:00.000Z";
    const later = "2026-11-30T23:30:00.000Z";
    expect(order([row("a1", earlier), row("a2", later)])).toEqual([later, earlier]);
  });
});
