// spec/frontend/views.md, "Who-builds counts come only from the committed 2026-09-17 snapshot pinned by its digest"
import { describe, expect, it } from "vitest";
import { summarizeWhoBuilds } from "../src/projections/statistics.ts";

describe("who-builds repository spelling", () => {
  it("counts a padded repository with the same repository recorded ordinarily", () => {
    const snapshot = {
      ledger: [{ repository: " Owner/Repo " }, { repository: "owner/repo" }, { repository: "other/repo" }],
      leaders: [{}, {}],
      window: { days: 30 },
    } as never;
    const summary = summarizeWhoBuilds(snapshot, (repositoryId) =>
      repositoryId === "owner/repo" ? { displayName: "Repo", description: null, projectId: "repo", projectName: "Repo" } : undefined,
    );
    expect(summary.repositories).toHaveLength(2);
    expect(summary.repositories[0]?.repositoryId).toBe("owner/repo");
    expect(summary.repositories[0]?.events).toBe(2);
    expect(summary.repositories[0]?.displayName).toBe("Repo");
  });
});
