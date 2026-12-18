import { describe, expect, test } from "vitest";
import { defineCommand, runCli, type CliIo } from "../src/runner.ts";

function createRecorder(): { readonly io: CliIo; readonly out: () => string } {
  const stdout: string[] = [];
  return {
    io: { writeOut: (text) => { stdout.push(text); }, writeErr: () => undefined },
    out: () => stdout.join(""),
  };
}

describe("runner JSON output", () => {
  test("emits JSON for command data that carries a BigInt instead of crashing", async () => {
    const command = defineCommand({
      name: "demo",
      summary: "demo",
      run: () => ({ ok: true, data: { total: 9007199254740993n } }),
    });
    const rec = createRecorder();
    expect(await runCli({ argv: ["demo", "--json"], commands: [command], rootDir: "/tmp", cwd: "/tmp", io: rec.io })).toBe(0);
    const parsed = JSON.parse(rec.out()) as { readonly ok: boolean; readonly data: { readonly total: string } };
    expect(parsed.ok).toBe(true);
    expect(parsed.data.total).toBe("9007199254740993");
  });

  test("still emits ordinary JSON data unchanged", async () => {
    const command = defineCommand({
      name: "demo",
      summary: "demo",
      run: () => ({ ok: true, data: { total: 42 } }),
    });
    const rec = createRecorder();
    expect(await runCli({ argv: ["demo", "--json"], commands: [command], rootDir: "/tmp", cwd: "/tmp", io: rec.io })).toBe(0);
    const parsed = JSON.parse(rec.out()) as { readonly data: { readonly total: number } };
    expect(parsed.data.total).toBe(42);
  });
});
