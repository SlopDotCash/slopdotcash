// spec/frontend/views.md, "Cycle archive filters keep only selections that a published cycle supports"
import type { CycleIndexEntry } from "@repo/settlement/client";
import { type ArchiveFilter, type CycleRecord, cycleMatches, keptFilter, noMatchNotice } from "../../../gen/frontend__views.ts";

export type FilterKey = "project" | "month" | "state";

export const filterKeys: ReadonlyArray<FilterKey> = ["project", "month", "state"];

export const filterLabels: Readonly<Record<FilterKey, string>> = { project: "Project", month: "Month", state: "State" };

const patterns: Readonly<Record<FilterKey, RegExp>> = {
  project: /^[a-z0-9-]{1,48}$/u,
  month: /^\d{4}-(0[1-9]|1[0-2])$/u,
  state: /^[a-z-]{1,40}$/u,
};

export interface ArchiveView {
  readonly filter: ArchiveFilter;
  readonly changed: boolean;
  readonly cycles: ReadonlyArray<CycleIndexEntry>;
  readonly noMatch: boolean;
  readonly options: Readonly<Record<FilterKey, ReadonlyArray<string>>>;
  readonly offered: ReadonlyArray<FilterKey>;
}

function recordedFilter(key: FilterKey, value: string): string {
  const recorded = key === "month" ? value.trim() : value.trim().toLowerCase();
  return patterns[key].test(recorded) ? recorded : "";
}

function normalizedFilter(filter: ArchiveFilter): ArchiveFilter {
  return {
    projectFilter: recordedFilter("project", filter.projectFilter),
    monthFilter: recordedFilter("month", filter.monthFilter),
    stateFilter: recordedFilter("state", filter.stateFilter),
  };
}

/** @throws {never} */
export function requestedFilter(params: URLSearchParams): ArchiveFilter {
  const read = (key: FilterKey) => recordedFilter(key, params.get(key) ?? "");
  return { projectFilter: read("project"), monthFilter: read("month"), stateFilter: read("state") };
}

/** @throws {never} */
export function selected(filter: ArchiveFilter, key: FilterKey): string {
  const recorded = key.trim().toLowerCase();
  const normalized = normalizedFilter(filter);
  return recorded === "project" ? normalized.projectFilter : recorded === "month" ? normalized.monthFilter : normalized.stateFilter;
}

/** @throws {never} */
function recordOf(cycle: CycleIndexEntry): CycleRecord {
  return { project: cycle.projectId.trim().toLowerCase(), month: cycle.cycleId.trim(), cycleState: cycle.state.trim().toLowerCase() };
}

/** @throws {never} */
export function archiveOrder(cycles: ReadonlyArray<CycleIndexEntry>): ReadonlyArray<CycleIndexEntry> {
  return [...cycles].sort((left, right) => right.cycleId.trim().localeCompare(left.cycleId.trim()) || left.projectId.trim().toLowerCase().localeCompare(right.projectId.trim().toLowerCase()));
}

/** @throws {never} */
export function archiveView(all: ReadonlyArray<CycleIndexEntry> | undefined, requested: ArchiveFilter): ArchiveView {
  const cycles = all ?? [];
  const records = cycles.map(recordOf);
  const wanted = normalizedFilter(requested);
  const filter = keptFilter(records, wanted, all !== undefined);
  const distinct = (pick: (record: CycleRecord) => string) => [...new Set(records.map(pick))];
  const options = { project: distinct((record) => record.project), month: distinct((record) => record.month), state: distinct((record) => record.cycleState) };
  return {
    filter,
    changed: filterKeys.some((key) => selected(filter, key) !== selected(wanted, key)),
    cycles: cycles.filter((cycle) => cycleMatches(recordOf(cycle), filter)),
    noMatch: noMatchNotice(records, filter),
    options,
    offered: filterKeys.filter((key) => options[key].length > 1 || selected(filter, key) !== ""),
  };
}

/** @throws {never} */
export function filterQuery(filter: ArchiveFilter): Readonly<Record<FilterKey, string>> {
  const normalized = normalizedFilter(filter);
  return { project: normalized.projectFilter, month: normalized.monthFilter, state: normalized.stateFilter };
}
