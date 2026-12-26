// spec/backend/backlogRule.md, "Fifty or more waiting pull requests take a project out of rotation"
import { describe, expect, it } from "vitest";
import { backlogFigures } from "../src/projects/backlogRule.ts";

const nowMs = Date.parse("2026-12-26T00:00:00.000Z");

describe("backlog figures from merge-activity reads", () => {
  it("a read observed in the future is not a recent read", () => {
    expect(
      backlogFigures(
        [{ observedAt: "2027-12-26T00:00:00.000Z", waitingOutside: 60, lastMergedAt: null }],
        nowMs,
      ),
    ).toBeNull();
    expect(
      backlogFigures(
        [
          { observedAt: "2026-12-26T00:00:00.001Z", waitingOutside: 60, lastMergedAt: null },
          { observedAt: "2026-12-25T00:00:00.000Z", waitingOutside: 3, lastMergedAt: "2026-12-20T00:00:00.000Z" },
        ],
        nowMs,
      ),
    ).toEqual({ waiting: 3, lastMergedAt: "2026-12-20T00:00:00.000Z" });
  });

  it("a merge dated in the future does not count as the latest merge", () => {
    expect(
      backlogFigures(
        [
          {
            observedAt: "2026-12-26T00:00:00.000Z",
            waitingOutside: 2,
            lastMergedAt: "2027-01-01T00:00:00.000Z",
          },
          {
            observedAt: "2026-12-25T00:00:00.000Z",
            waitingOutside: 1,
            lastMergedAt: "2026-12-10T00:00:00.000Z",
          },
        ],
        nowMs,
      ),
    ).toEqual({ waiting: 3, lastMergedAt: "2026-12-10T00:00:00.000Z" });
  });

  it("reads at now and exactly three days old still count", () => {
    expect(
      backlogFigures(
        [
          { observedAt: "2026-12-26T00:00:00.000Z", waitingOutside: 1, lastMergedAt: "2026-12-26T00:00:00.000Z" },
          { observedAt: "2026-12-23T00:00:00.000Z", waitingOutside: 2, lastMergedAt: null },
          { observedAt: "2026-12-22T23:59:59.999Z", waitingOutside: 40, lastMergedAt: null },
        ],
        nowMs,
      ),
    ).toEqual({ waiting: 3, lastMergedAt: "2026-12-26T00:00:00.000Z" });
  });
});
