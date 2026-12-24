import { describe, expect, it } from "vitest";
import { summarizeWhoBuilds } from "../src/projections/statistics.ts";

describe("summarizeWhoBuilds repository identity", () => {
  it("merges case-variant spellings of the same repository", () => {
    const summary = summarizeWhoBuilds(
      { ledger: [{ repository: "Owner/Repo" }, { repository: "owner/repo" }, { repository: "other/project" }], leaders: [], window: { days: 30, from: "", to: "" } } as never,
      () => undefined,
    );
    expect(summary.repositories).toHaveLength(2);
    expect(summary.repositories[0]).toMatchObject({ repositoryId: "Owner/Repo", events: 2 });
    expect(summary.repositories[0]?.share).toBeCloseTo(2 / 3);
  });
  it("keeps distinct repositories separate", () => {
    const summary = summarizeWhoBuilds(
      { ledger: [{ repository: "owner/one" }, { repository: "owner/two" }], leaders: [], window: { days: 30, from: "", to: "" } } as never,
      () => undefined,
    );
    expect(summary.repositories.map((row) => row.repositoryId)).toEqual(["owner/one", "owner/two"]);
  });
});
