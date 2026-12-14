// spec: spec/slopbot/publicFeeds.md, "Feeds serve only registered history repositories with strictly validated cursors, 100 items per page and no-store"
import { describe, expect, it } from "vitest";
import { historyFeedQuery, penaltyFeedQuery } from "../src/feeds/routes.vibe";

describe("feed query validation", () => {
  it("refuses a repeated penalty parameter", () => {
    expect(penaltyFeedQuery(new URLSearchParams("project=slop&after=abc")).cursorWellFormed).toBe(true);
    expect(penaltyFeedQuery(new URLSearchParams("project=slop&after=abc&after=def")).cursorWellFormed).toBe(false);
    expect(penaltyFeedQuery(new URLSearchParams("project=slop&project=other")).cursorWellFormed).toBe(false);
    expect(penaltyFeedQuery(new URLSearchParams("project=slop&history=1&history=1")).cursorWellFormed).toBe(false);
  });

  it("refuses a repeated history parameter", () => {
    expect(historyFeedQuery("ValueHistoryFeed", new URLSearchParams("repository=owner/repo&pull=12")).nodeIdConflict).toBe(false);
    expect(historyFeedQuery("ValueHistoryFeed", new URLSearchParams("repository=owner/repo&pull=12&pull=13")).nodeIdConflict).toBe(true);
    expect(historyFeedQuery("WorkUnitHistoryFeed", new URLSearchParams("repository=owner/repo&pull=12&through=9&through=10")).nodeIdConflict).toBe(true);
  });
});
