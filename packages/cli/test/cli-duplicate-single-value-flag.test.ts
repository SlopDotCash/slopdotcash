import path from "node:path";
import { describe, expect, test } from "vitest";
import { commands, defineCommand, runCli, type CliIo } from "../src/index.ts";
const templateRoot = path.resolve(import.meta.dirname, "../../..");
function recorder(): { io: CliIo; stdout: string[]; stderr: string[] } {
  const stdout: string[] = [];
  const stderr: string[] = [];
  return { stdout, stderr, io: { writeOut: (text: string) => stdout.push(text), writeErr: (text: string) => stderr.push(text) } };
}
function echoCommand(onRun: () => void) {
  return defineCommand({
    name: "echo",
    summary: "Echo parsed flags",
    usage: "pnpm cli echo [--stage <stage>] [--header <header>] [--dry] [--json]",
    flags: {
      stage: { kind: "string", short: "s" },
      header: { kind: "string", multiple: true },
      dry: { kind: "boolean" },
    },
    run: ({ flags, positionals }) => {
      onRun();
      return { ok: true, data: { stage: flags.stage, header: flags.header, dry: flags.dry, positionals }, lines: ["echoed"] };
    },
  });
}
describe("duplicate single-value CLI flags", () => {
  test("rejects a repeated single-value string flag instead of last-wins", async () => {
    let runs = 0;
    const echo = echoCommand(() => { runs += 1; });
    for (const argv of [
      ["echo", "--stage", "staging", "--stage", "production", "--json"],
      ["echo", "-s", "staging", "--stage=production", "--json"],
      ["echo", "-sstaging", "--stage", "production", "--json"],
    ]) {
      const { io, stdout } = recorder();
      const code = await runCli({ argv, commands: [echo], rootDir: templateRoot, cwd: templateRoot, io });
      expect(code).toBe(2);
      expect(JSON.parse(stdout.join(""))).toEqual({ ok: false, command: "echo", error: "Flag --stage may only be given once." });
    }
    expect(runs).toBe(0);
    const { io, stdout } = recorder();
    const code = await runCli({ argv: ["status", "--package", "@repo/app", "--package", "@repo/cli", "--json"], commands, rootDir: templateRoot, cwd: templateRoot, io });
    expect(code).toBe(2);
    expect(JSON.parse(stdout.join(""))).toEqual({ ok: false, command: "status", error: "Flag --package may only be given once." });
  });
  test("still accepts repeatable, boolean, and post-separator flags", async () => {
    let runs = 0;
    const echo = echoCommand(() => { runs += 1; });
    const first = recorder();
    expect(await runCli({ argv: ["echo", "--stage", "staging", "--header", "a", "--header", "b", "--dry", "--dry", "--json"], commands: [echo], rootDir: templateRoot, cwd: templateRoot, io: first.io })).toBe(0);
    expect(JSON.parse(first.stdout.join(""))).toEqual({ ok: true, command: "echo", data: { stage: "staging", header: ["a", "b"], dry: true, positionals: [] } });
    const second = recorder();
    expect(await runCli({ argv: ["echo", "--stage", "staging", "--", "--stage", "production", "--json"], commands: [echo], rootDir: templateRoot, cwd: templateRoot, io: second.io })).toBe(0);
    expect(runs).toBe(2);
  });
});
