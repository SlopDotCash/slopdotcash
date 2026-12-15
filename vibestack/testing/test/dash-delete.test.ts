import { describe, expect, it } from "@effect/vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { decide, shellDeletes } from "../../guard.ts";

describe("deleting a dash-named file", () => {
  it("counts the operand after -- as a file the command deletes", () => {
    expect(shellDeletes("rm -- -notes.test.ts", "/project")).toEqual([path.join("/project", "-notes.test.ts")]);
    expect(shellDeletes("git rm -- -notes.test.ts", "/project")).toEqual([path.join("/project", "-notes.test.ts")]);
    expect(shellDeletes("rm -rf test/a.test.ts", "/project")).toEqual([path.join("/project", "test/a.test.ts")]);
  });

  it("asks before a dash-named test is deleted", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-guard-"));
    fs.mkdirSync(path.join(root, ".git"));
    expect(decide({ tool: "Bash", command: "rm -- -notes.test.ts", cwd: root }).kind).toBe("ask");
    expect(decide({ tool: "Bash", command: "rm -- -notes.txt", cwd: root }).kind).toBe("allow");
  });
});
