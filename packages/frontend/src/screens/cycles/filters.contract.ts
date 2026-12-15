// spec/frontend/views.md, "Cycle archive filters keep only selections that a published cycle supports"
import type { CycleIndexEntry } from "@repo/settlement/client";
import { vectors } from "../../kernels/vectors.ts";
import { archiveView } from "./filters.ts";

const cycle = (projectId: string, cycleId: string, state: string): CycleIndexEntry =>
  ({ projectId, cycleId, state }) as CycleIndexEntry;

const cycles = [
  cycle("zeta", "2026-12", "paid"),
  cycle("alpha", "2026-11", "review"),
  cycle("zeta", "2026-11", "paid"),
  cycle("mid", "2026-12", "closed-no-awards"),
];

export const archiveFilterOptionsHaveAStableOrder = vectors<ReadonlyArray<CycleIndexEntry>, unknown>([
  [cycles, { project: ["alpha", "mid", "zeta"], month: ["2026-12", "2026-11"], state: ["closed-no-awards", "paid", "review"] }],
  [[...cycles].reverse(), { project: ["alpha", "mid", "zeta"], month: ["2026-12", "2026-11"], state: ["closed-no-awards", "paid", "review"] }],
], (input) => archiveView(input, { projectFilter: "", monthFilter: "", stateFilter: "" }).options);
