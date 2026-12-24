// spec/points/localGitObjects.md, "A line proof or an implementation digest takes its objects from the local clone first, checked like a GitHub fetch, and asks GitHub only for what the clone cannot give"
import { spawn } from "node:child_process";
import { describe, expect, it } from "vitest";
import { groupAlive, killGroup } from "../src/git/helperChannel.ts";

describe("helper process group signalling", () => {
  it("refuses pid values that would signal our own group or every process", () => {
    expect(groupAlive(0)).toBe(false);
    expect(groupAlive(1)).toBe(false);
    expect(groupAlive(-process.pid)).toBe(false);
    expect(groupAlive(1.5)).toBe(false);
    expect(groupAlive(Number.NaN)).toBe(false);
    expect(() => {
      killGroup(0);
      killGroup(1);
      killGroup(-1);
    }).not.toThrow();
  });

  it("still finds and kills a real detached group leader", async () => {
    const child = spawn(process.execPath, ["-e", "setTimeout(() => {}, 30000)"], { detached: true, stdio: "ignore" });
    try {
      expect(child.pid).toBeGreaterThan(1);
      expect(groupAlive(child.pid as number)).toBe(true);
      const exited = new Promise<void>((resolve) => child.once("exit", () => resolve()));
      killGroup(child.pid as number);
      await exited;
      expect(groupAlive(child.pid as number)).toBe(false);
    } finally {
      if (child.pid !== undefined) killGroup(child.pid);
    }
  });
});
