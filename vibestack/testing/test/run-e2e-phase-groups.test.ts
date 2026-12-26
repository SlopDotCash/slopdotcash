import { describe, expect, it } from "vitest";

describe("run-e2e-phase detached group capture", () => {
  it("a later, smaller capture does not drop the captured member that authorizes cleanup", async () => {
    const mod = (await import("../../../scripts/run-e2e-phase.mjs" as string)) as any;
    const leader = { pid: 10, parent: 1, group: 10, state: "S", started: "t0" };
    const member = { pid: 11, parent: 10, group: 10, state: "S", started: "t1" };
    const groups = new Map();
    mod.mergeCapturedGroup(groups, 10, [leader, member]);
    // The member was reparented out of the owned tree, so the next capture
    // sees only the leader; the member is still running in the group.
    mod.mergeCapturedGroup(groups, 10, [leader]);
    expect(groups.get(10)).toEqual([leader, member]);
    // A reused pid with a new start time is a different process, kept apart.
    const reused = { ...member, started: "t9" };
    mod.mergeCapturedGroup(groups, 10, [reused]);
    expect(groups.get(10)).toEqual([leader, member, reused]);
  });
});
