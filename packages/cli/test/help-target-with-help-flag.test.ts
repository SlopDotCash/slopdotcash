import { describe, expect, test } from "vitest";
import { defineCommand, runCli, type CliIo } from "../src/runner.ts";

const probe = defineCommand({
  name: "probe",
  summary: "Probe help routing",
  run: () => ({ ok: true, data: {} }),
});

async function run(argv: readonly string[]): Promise<{ code: number; out: string; err: string }> {
  let out = "";
  let err = "";
  const io: CliIo = {
    writeOut: (text) => {
      out += text;
    },
    writeErr: (text) => {
      err += text;
    },
  };
  const code = await runCli({ argv, commands: [probe], rootDir: "/repo", cwd: "/repo", io });
  return { code, out, err };
}

describe("help with an explicit target and a help flag", () => {
  test("shows the named command's help, not the global list", async () => {
    for (const argv of [["help", "probe", "--help"], ["help", "probe", "-h"], ["--help", "help", "probe"]] as const) {
      const result = await run([...argv]);
      expect(result.code).toBe(0);
      expect(result.out).toContain("Usage: pnpm cli probe");
      expect(result.out).not.toContain("Commands:");
    }
    const structured = await run(["help", "probe", "--help", "--json"]);
    expect(structured.code).toBe(0);
    expect(JSON.parse(structured.out)).toMatchObject({ ok: true, command: "help", data: { name: "probe" } });
  });

  test("refuses an unknown target instead of silently listing commands", async () => {
    for (const argv of [["help", "nope", "--help"], ["help", "nope", "-h"]] as const) {
      const result = await run([...argv]);
      expect(result.code).toBe(2);
      expect(result.err).toContain('Unknown command "nope"');
      expect(result.out).toBe("");
    }
  });

  test("still shows the global list when no target is named", async () => {
    for (const argv of [["help"], ["help", "--help"], ["--help"], ["probe", "--help"]] as const) {
      const result = await run([...argv]);
      expect(result.code).toBe(0);
      expect(result.out).toContain(argv[0] === "probe" ? "Usage: pnpm cli probe" : "Commands:");
    }
  });
});
