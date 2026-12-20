import { afterEach, describe, expect, it, vi } from "vitest";
import { groupAlive, killGroup } from "../src/git/helperChannel.ts";

describe("helper group pid", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("signals nothing for pids that cannot be a spawned helper group", () => {
    const kill = vi.spyOn(process, "kill").mockImplementation(() => true);
    for (const pid of [0, 1, -123, 1.5, Number.NaN]) {
      killGroup(pid);
      expect(groupAlive(pid)).toBe(false);
    }
    expect(kill).not.toHaveBeenCalled();
  });

  it("still signals a real helper group pid", () => {
    const kill = vi.spyOn(process, "kill").mockImplementation(() => true);
    killGroup(424242);
    expect(groupAlive(424242)).toBe(true);
    expect(kill).toHaveBeenCalledWith(-424242, "SIGKILL");
    expect(kill).toHaveBeenCalledWith(-424242, 0);
  });
});
