import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { decide } from "../../guard.ts";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "guard-dotdot-"));
fs.mkdirSync(path.join(root, ".git"));
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

describe("a directory named ..foo inside the project", () => {
  it("asks before deleting a test under it", () => {
    expect(decide({ tool: "Bash", command: "rm ..foo/test/x.test.ts", cwd: root }).kind).toBe("ask");
    expect(decide({ tool: "Bash", command: "rm test/x.test.ts", cwd: root }).kind).toBe("ask");
    expect(decide({ tool: "Bash", command: "rm ../outside.test.ts", cwd: root }).kind).toBe("allow");
  });
});
