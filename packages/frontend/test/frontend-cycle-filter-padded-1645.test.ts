// spec/frontend/views.md, "Cycle archive filters keep only selections that a published cycle supports"
import { describe, expect, it } from "vitest";
import { archiveView, filterQuery, requestedFilter, selected } from "../src/screens/cycles/filters.ts";

const cycles = (pad: (value: string) => string) =>
  [
    { projectId: pad("alpha"), cycleId: pad("2026-12"), state: pad("paid") },
    { projectId: pad("beta"), cycleId: pad("2026-11"), state: pad("review") },
  ] as never;
const padded = (value: string) => ` ${value} `;
const plain = (value: string) => value;
const shown = (view: ReturnType<typeof archiveView>) => ({
  filter: view.filter, changed: view.changed, noMatch: view.noMatch,
  options: view.options, offered: view.offered,
  projects: view.cycles.map((cycle) => cycle.projectId.trim().toLowerCase()),
});

describe("cycle filter recording spelling", () => {
  it("keeps a padded selection the same as an ordinary one", () => {
    const params = new URLSearchParams({ project: " Alpha ", month: " 2026-12 ", state: " Paid " });
    expect(requestedFilter(params)).toEqual({ projectFilter: "alpha", monthFilter: "2026-12", stateFilter: "paid" });
    expect(requestedFilter(new URLSearchParams({ project: " not a project " }))).toEqual({ projectFilter: "", monthFilter: "", stateFilter: "" });
    expect(selected(requestedFilter(params), " Project " as never)).toBe("alpha");
    expect(filterQuery({ projectFilter: " Alpha ", monthFilter: " 2026-12 ", stateFilter: " Paid " })).toEqual({ project: "alpha", month: "2026-12", state: "paid" });
  });

  it("filters a padded archive the same as an ordinary one", () => {
    const wanted = { projectFilter: " Alpha ", monthFilter: "", stateFilter: "" };
    const plainWanted = { projectFilter: "alpha", monthFilter: "", stateFilter: "" };
    expect(shown(archiveView(cycles(padded), wanted))).toEqual(shown(archiveView(cycles(plain), plainWanted)));
    expect(shown(archiveView(cycles(plain), plainWanted)).projects).toEqual(["alpha"]);
  });
});
