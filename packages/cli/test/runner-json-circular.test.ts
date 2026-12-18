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
  test("emits JSON for command data that carries a circular reference instead of crashing", async () => {
    const data: { name: string; self?: unknown } = { name: "demo" };
    data.self = data;
    const command = defineCommand({
      name: "demo",
      summary: "demo",
      run: () => ({ ok: true, data }),
    });
    const rec = createRecorder();
    expect(await runCli({ argv: ["demo", "--json"], commands: [command], rootDir: "/tmp", cwd: "/tmp", io: rec.io })).toBe(0);
    const parsed = JSON.parse(rec.out()) as { readonly ok: boolean; readonly data: { readonly name: string; readonly self: string } };
    expect(parsed.ok).toBe(true);
    expect(parsed.data.name).toBe("demo");
    expect(parsed.data.self).toBe("[Circular]");
  });

  test("still emits a shared reference twice and ordinary data unchanged", async () => {
    const shared = { total: 42 };
    const command = defineCommand({
      name: "demo",
      summary: "demo",
      run: () => ({ ok: true, data: { first: shared, second: shared } }),
    });
    const rec = createRecorder();
    expect(await runCli({ argv: ["demo", "--json"], commands: [command], rootDir: "/tmp", cwd: "/tmp", io: rec.io })).toBe(0);
    const parsed = JSON.parse(rec.out()) as { readonly data: { readonly first: { readonly total: number }; readonly second: { readonly total: number } } };
    expect(parsed.data.first.total).toBe(42);
    expect(parsed.data.second.total).toBe(42);
  });
});
