// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { describe, expect, it } from "vitest";
import { aggregateLeaderboard } from "../src/release/record/agg.ts";

const citation = 'spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"';

describe("Release record leaderboard contributors", () => {
  it(`counts each named leader once, not each leader row (${citation})`, () => {
    const result = aggregateLeaderboard({
      leaders: [
        { actor: { id: "1", login: "alice" } },
        { actor: { id: " 1 ", login: "alice" } },
        { actorId: "1" },
        { actor: { login: " Bob " } },
        { actor: { login: "bob" } },
        { actor: { id: "  " } },
        { actor: null },
        {},
        null,
        { actor: { id: "2", login: "carol" } },
      ],
    });
    expect(result.contributors).toBe(3);
  });

  it(`still counts distinct leaders named by id, actorId, or login (${citation})`, () => {
    const result = aggregateLeaderboard({
      leaders: [{ actorId: "1" }, { actor: { login: "bob" } }, { actor: { id: "3" } }],
    });
    expect(result.contributors).toBe(3);
  });
});
