import { describe, expect, it } from "vitest";
import { standingHistory } from "../src/screens/points/standings.ts";

const ada = { id: "U_ada", login: "ada" };
const row = (key: string, category: string, amount: number) => ({
  recordedAt: "2026-11-15T00:00:00.000Z",
  award: { key, actor: ada, projectId: "engine", category, amount, occurredAt: "2026-11-10T00:00:00.000Z", sourceId: `src-${key}` },
});
const journal = (merged: string, penaltyCategory: string) =>
  ({ generatedAt: "2026-11-15T00:00:00.000Z", revisions: [row("k1", merged, 5), row("k2", penaltyCategory, -3)] }) as never;

describe("a journal category recorded with underscores", () => {
  it("still earns, counts the merged pull and bounds the penalty", () => {
    const found = standingHistory(journal("merged_pull_request", "slopbot_penalty"));
    const ordinary = standingHistory(journal("merged-pull-request", "slopbot-penalty"));
    expect(found.entries).toEqual(ordinary.entries);
    expect(found.entries[0]?.points).toBe(2);
    expect(found.merged).toEqual(ordinary.merged);
    expect(found.merged[0]?.points).toBe(1);
  });
  it("still reads substantive reviews and evaluated contributions as accepted work", () => {
    const found = standingHistory({
      generatedAt: "2026-11-15T00:00:00.000Z",
      revisions: [row("k1", "substantive_review", 7), row("k2", "Evaluated_Contribution", 4)],
    } as never);
    expect(found.entries[0]?.points).toBe(11);
  });
});
