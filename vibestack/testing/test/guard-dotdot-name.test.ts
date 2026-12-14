import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { decide } from "../../guard.ts";

const tempDirs: string[] = [];
afterEach(() => {
  while (tempDirs.length > 0) fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
});

describe("guard project boundary", () => {
  it("asks before deleting a test under a directory whose name starts with two dots", () => {
    const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-guard-dotdot-")));
    tempDirs.push(root);
    fs.mkdirSync(path.join(root, ".git"));
    expect(decide({ tool: "Bash", command: "rm ..foo/test/check.test.ts", cwd: root }).kind).toBe("ask");
    expect(decide({ tool: "Bash", command: "rm test/check.test.ts", cwd: root }).kind).toBe("ask");
    expect(decide({ tool: "Bash", command: "rm ../outside/test/check.test.ts", cwd: root }).kind).toBe("allow");
  });
});
