import { expect, it } from "vitest";
import { backlogFigures, backlogState } from "../src/projects/backlogRule.ts";

const nowMs = Date.parse("2026-12-12T00:00:00.000Z");
const project = { status: "active", reward: { kind: "monthly-pool", monthlyCapMinor: "100000" } };

it(`a read whose time is not an exact instant counts nothing (spec/backend/backlogRule.md, "Fifty or more waiting pull requests take a project out of rotation")`, () => {
  expect(backlogFigures([{ observedAt: "Dec 12 2026", waitingOutside: 60, lastMergedAt: null }], nowMs)).toBeNull();
  const state = backlogState(project, [{ observedAt: "2026-12-12T00:00:00.000Z", waitingOutside: 60, lastMergedAt: null }], nowMs);
  expect(state.reason).toBe("backlog");
});

it(`a merge seconds ahead of the clock clears dormancy (spec/backend/backlogRule.md, "Work waiting with no merge in fourteen days is dormant")`, () => {
  const state = backlogState(
    project,
    [{ observedAt: "2026-12-12T00:00:05.000Z", waitingOutside: 3, lastMergedAt: "2026-12-12T00:00:05.000Z" }],
    nowMs,
  );
  expect(state.figures).toEqual({ waiting: 3, lastMergedAt: "2026-12-12T00:00:05.000Z" });
  expect(state.reason).toBeNull();
  const stale = backlogState(
    project,
    [{ observedAt: "2026-12-11T00:00:00.000Z", waitingOutside: 3, lastMergedAt: "2026-11-01T00:00:00.000Z" }],
    nowMs,
  );
  expect(stale.reason).toBe("dormant");
});
