import { spawn } from "node:child_process";
import path from "node:path";
import { describe, expect, test } from "vitest";

const mainPath = path.resolve(import.meta.dirname, "../src/main.ts");
const rootDir = path.resolve(import.meta.dirname, "../../..");

function runWithClosedPipe(args: readonly string[], closed: "stdout" | "stderr"): Promise<{ code: number | null; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [mainPath, ...args], { cwd: rootDir, stdio: ["ignore", "pipe", "pipe"] });
    let stderr = "";
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf8");
    });
    child.stdout.on("data", () => undefined);
    child.on("error", reject);
    child.on("close", (code) => resolve({ code, stderr }));
    // Close the read end before the CLI writes, as `| head` does once it has
    // seen enough: the first write then meets a broken pipe.
    child[closed].destroy();
  });
}

describe("project CLI broken pipe", () => {
  test("ends quietly when the stdout reader closes early instead of crashing on EPIPE", async () => {
    const result = await runWithClosedPipe(["status", "--json"], "stdout");
    expect(result.stderr).not.toContain("EPIPE");
    expect(result.code).toBe(0);
  });

  test("keeps the failure exit code when the stderr reader closes early", async () => {
    const result = await runWithClosedPipe(["no-such-command"], "stderr");
    expect(result.stderr).not.toContain("EPIPE");
    // Unknown command is exit 2; a broken stderr pipe must not mask it as 0.
    expect(result.code).toBe(2);
  });
});
