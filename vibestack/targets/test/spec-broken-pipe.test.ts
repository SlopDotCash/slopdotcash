import { spawn } from "node:child_process";
import path from "node:path";
import { describe, expect, it } from "vitest";

const specCli = path.resolve(import.meta.dirname, "../../spec.ts");

describe("vibestack spec CLI broken pipe", () => {
  it("ends quietly when the stdout reader closes early instead of crashing on EPIPE", async () => {
    const result = await new Promise<{ code: number | null; stderr: string }>((resolve, reject) => {
      const child = spawn(process.execPath, [specCli, "--help"], { stdio: ["ignore", "pipe", "pipe"] });
      let stderr = "";
      child.stderr.on("data", (chunk: Buffer) => {
        stderr += chunk.toString("utf8");
      });
      child.stdout.on("data", () => undefined);
      child.on("error", reject);
      child.on("close", (code) => resolve({ code, stderr }));
      // Close the read end before the CLI writes, as `| head` does once it
      // has seen enough: the first write then meets a broken pipe.
      child.stdout.destroy();
    });
    expect(result.stderr).not.toContain("EPIPE");
    expect(result.code).toBe(0);
  });
});
