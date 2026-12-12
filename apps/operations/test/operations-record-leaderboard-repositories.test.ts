// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { describe, expect, it } from "vitest";
import { aggregateLeaderboard } from "../src/release/record/agg.ts";

const citation = 'spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"';

describe("Release record leaderboard repositories", () => {
  it(`publishes each named repository once, not each repository row (${citation})`, () => {
    const result = aggregateLeaderboard({
      repositories: [
        { id: "1", displayName: "Slop", githubUrl: "https://github.com/SlopDotCash/slopdotcash", projectId: "slop" },
        { id: " 1 ", displayName: "Slop again", githubUrl: "https://github.com/SlopDotCash/slopdotcash", projectId: "slop" },
        { id: "", displayName: "", githubUrl: "", projectId: "" },
        null,
        "not-a-repository",
        { displayName: "Eliza", githubUrl: "https://github.com/elizaOS/eliza/", projectId: "eliza" },
        { githubUrl: "https://github.com/ELIZAOS/ELIZA", projectId: "eliza" },
        { id: "2", displayName: "Feed", githubUrl: "https://github.com/feedforagents/feed", projectId: "feed" },
      ],
    });
    expect(result.repositories.map((r) => r.projectId)).toEqual(["slop", "eliza", "feed"]);
    expect(result.repositories[0]).toEqual({
      id: "1",
      displayName: "Slop",
      url: "https://github.com/SlopDotCash/slopdotcash",
      projectId: "slop",
    });
  });

  it(`still publishes distinct repositories named only by project or display name (${citation})`, () => {
    const result = aggregateLeaderboard({
      repositories: [{ projectId: "asi" }, { displayName: "Charter" }],
    });
    expect(result.repositories).toHaveLength(2);
  });
});
