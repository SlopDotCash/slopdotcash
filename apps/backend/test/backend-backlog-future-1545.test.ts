// spec/backend/backlogRule.md, "Fifty or more waiting pull requests take a project out of rotation"
import { describe, expect, it } from "vitest";
import { backlogFigures } from "../src/projects/backlogRule.ts";

describe("backlog figures freshness", () => {
  const nowMs = Date.parse("2026-12-19T12:00:00.000Z");

  it("counts a current read", () => {
    expect(
      backlogFigures([{ observedAt: "2026-12-19T11:59:00.000Z", waitingOutside: 60, lastMergedAt: "2026-12-18T12:00:00.000Z" }], nowMs),
    ).toEqual({ waiting: 60, lastMergedAt: "2026-12-18T12:00:00.000Z" });
  });

  it("ignores a read dated in the future instead of treating it as fresh", () => {
    expect(
      backlogFigures([{ observedAt: "2026-12-19T13:00:00.000Z", waitingOutside: 60, lastMergedAt: null }], nowMs),
    ).toBeNull();
  });

  it("ignores a future merge time on a current read", () => {
    expect(
      backlogFigures([{ observedAt: "2026-12-19T11:59:00.000Z", waitingOutside: 3, lastMergedAt: "2026-12-20T12:00:00.000Z" }], nowMs),
    ).toEqual({ waiting: 3, lastMergedAt: null });
  });
});
