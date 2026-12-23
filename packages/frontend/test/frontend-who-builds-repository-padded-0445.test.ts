// spec/frontend/views.md, "Who-builds counts come only from the committed 2026-09-17 snapshot pinned by its digest"
import { describe, expect, it } from "vitest";
import { summarizeWhoBuilds } from "../src/projections/statistics.ts";
const describeRepository = (repositoryId: string) =>
  repositoryId === "octo/engine" ? { displayName: "Engine", description: null, projectId: "engine", projectName: "Engine" } : undefined;
const summary = (repositories: ReadonlyArray<string>) =>
  summarizeWhoBuilds({ ledger: repositories.map((repository) => ({ repository })), leaders: [{}, {}], window: { days: 30 } } as never, describeRepository);
describe("who-builds repository recorded padded", () => {
  it("still counts every spelling as the one repository", () => {
    const found = summary([" Octo/Engine ", "OCTO/ENGINE", "octo/engine"]);
    expect(found.scoredEvents).toBe(3);
    expect(found.contributors).toBe(2);
    expect(found.windowDays).toBe(30);
    expect(found.repositories).toEqual([
      { repositoryId: "octo/engine", displayName: "Engine", description: null, projectId: "engine", projectName: "Engine", events: 3, share: 1 },
    ]);
    expect(summary(["octo/engine"]).repositories[0]?.events).toBe(1);
  });
  it("still lists an unknown repository under its own name", () => {
    expect(summary([" Nowhere/Thing "]).repositories).toEqual([
      { repositoryId: "nowhere/thing", displayName: "nowhere/thing", description: null, projectId: null, projectName: null, events: 1, share: 1 },
    ]);
  });
});
