import { describe, expect, it } from "vitest";
import { type JournalRow, standingHistory, standingRows } from "../src/screens/points/standings.ts";

const alice = { id: "U_alice", login: "alice" };
const at = "2026-11-10T00:00:00.000Z";
const revision = (recordedAt: string, amount: number): JournalRow => ({
  recordedAt,
  award: { key: "k1", actor: alice, projectId: "slop", category: "merged-pull-request", amount, occurredAt: at },
});
const points = (revisions: ReadonlyArray<JournalRow>) =>
  standingRows(standingHistory({ generatedAt: at, revisions }), "lifetime", Date.parse(at)).map((r) => [r.actor.login, r.points]);

describe("standings latest revision", () => {
  it("counts the revision recorded latest even when an older revision arrives after it", () => {
    expect(points([revision("2026-11-11T00:00:00.000Z", 10), revision("2026-11-10T00:00:00.000Z", 99)])).toEqual([["alice", 10]]);
  });

  it("still counts a newer revision that arrives after an older one", () => {
    expect(points([revision("2026-11-10T00:00:00.000Z", 99), revision("2026-11-11T00:00:00.000Z", 10)])).toEqual([["alice", 10]]);
    expect(points([revision(at, 10), revision(at, 20)])).toEqual([["alice", 20]]);
  });
});
