import { describe, expect, it } from "vitest";
import { archiveView } from "../src/screens/cycles/filters.ts";
describe("archive duplicate cycle", () => {
  it("a cycle named twice in the archive shows once", () => {
    const entry = { projectId: "project", cycleId: "2026-12", state: "paid" };
    const filter = { projectFilter: "", monthFilter: "", stateFilter: "" };
    expect(archiveView([entry, entry] as never, filter).cycles).toHaveLength(1);
    expect(archiveView([entry, { ...entry, cycleId: "2026-11" }] as never, filter).cycles).toHaveLength(2);
  });
});
