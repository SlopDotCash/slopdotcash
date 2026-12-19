// spec/points/localGitObjects.md, "A line proof or an implementation digest takes its objects from the local clone first, checked like a GitHub fetch, and asks GitHub only for what the clone cannot give"
import { spawn } from "node:child_process";
import { assert, describe, it } from "@effect/vitest";
import { groupAlive, killGroup } from "../src/git/helperChannel.ts";

describe("killGroup and groupAlive", () => {
  it("never signals a group the helper did not name: not every process, not our own group, not a single process by a negative pid", () => {
    for (const pid of [1, 0, -42, 1.5, Number.NaN, process.pid]) {
      assert.strictEqual(groupAlive(pid), false, `groupAlive(${pid})`);
      killGroup(pid);
    }
  });

  it("still ends a real detached group", async () => {
    const child = spawn(process.execPath, ["-e", "setTimeout(() => {}, 60000)"], { detached: true, stdio: "ignore" });
    const pid = child.pid ?? 0;
    try {
      assert.strictEqual(groupAlive(pid), true);
      killGroup(pid);
      await new Promise<void>((resolve) => child.once("exit", () => resolve()));
    } finally {
      killGroup(pid);
    }
  });
});
