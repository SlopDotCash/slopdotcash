import { expect, it } from "vitest";
import { backlogFigures } from "../src/projects/backlogRule.ts";

const nowMs = Date.parse("2026-12-12T00:00:00.000Z");

it(`a future-dated or non-instant read decides nothing (spec/backend/backlogRule.md, "No recent read decides nothing, and nothing leaves rotation before 1 December 2026")`, () => {
  expect(backlogFigures([{ observedAt: "2026-12-13T00:00:00.000Z", waitingOutside: 60, lastMergedAt: null }], nowMs)).toBeNull();
  expect(backlogFigures([{ observedAt: "Dec 12 2026", waitingOutside: 60, lastMergedAt: null }], nowMs)).toBeNull();
});

it(`a current read counts and a future last-merge time is ignored (spec/backend/backlogRule.md, "No recent read decides nothing, and nothing leaves rotation before 1 December 2026")`, () => {
  const figures = backlogFigures(
    [{ observedAt: "2026-12-12T00:00:00.000Z", waitingOutside: 60, lastMergedAt: "2027-01-01T00:00:00.000Z" }],
    nowMs,
  );
  expect(figures).toEqual({ waiting: 60, lastMergedAt: null });
  const merged = backlogFigures(
    [{ observedAt: "2026-12-11T00:00:00.000Z", waitingOutside: 3, lastMergedAt: "2026-12-10T00:00:00.000Z" }],
    nowMs,
  );
  expect(merged).toEqual({ waiting: 3, lastMergedAt: "2026-12-10T00:00:00.000Z" });
});
