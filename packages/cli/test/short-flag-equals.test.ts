import path from "node:path";
import { describe, expect, test } from "vitest";
import { commands, runCli, type CliIo } from "../src/index.ts";

const templateRoot = path.resolve(import.meta.dirname, "../../..");

function createRecorder(): { readonly io: CliIo; readonly out: () => string; readonly err: () => string } {
  const stdout: string[] = [];
  const stderr: string[] = [];
  return {
    io: {
      writeOut: (text) => {
        stdout.push(text);
      },
      writeErr: (text) => {
        stderr.push(text);
      },
    },
    out: () => stdout.join(""),
    err: () => stderr.join(""),
  };
}

describe("short string flag attached values", () => {
  test("-p=<value> names the same value as --package=<value>, -p <value> and -p<value>", async () => {
    for (const argv of [
      ["status", "-p=@repo/app", "--json"],
      ["status", "--package=@repo/app", "--json"],
      ["status", "-p", "@repo/app", "--json"],
      ["status", "-p@repo/app", "--json"],
    ]) {
      const rec = createRecorder();
      expect(await runCli({ argv, commands, rootDir: templateRoot, cwd: templateRoot, io: rec.io })).toBe(0);
      const parsed = JSON.parse(rec.out()) as {
        readonly ok: boolean;
        readonly data: { readonly packages: readonly { readonly name: string; readonly path: string }[] };
      };
      expect(parsed.ok).toBe(true);
      expect(parsed.data.packages.map((pkg) => ({ name: pkg.name, path: pkg.path }))).toEqual([
        { name: "@repo/app", path: "apps/app" },
      ]);
    }
  });

  test("-p= is an empty value, not the value \"=\"", async () => {
    const rec = createRecorder();
    expect(
      await runCli({ argv: ["status", "-p=", "--json"], commands, rootDir: templateRoot, cwd: templateRoot, io: rec.io }),
    ).toBe(2);
    expect(JSON.parse(rec.out()) as unknown).toEqual({
      ok: false,
      command: "status",
      error: "--package must not be empty.",
    });
  });

  test("a value that itself starts with = keeps it, and -- stops flag parsing", async () => {
    const equals = createRecorder();
    expect(
      await runCli({ argv: ["status", "-p==@repo/app", "--json"], commands, rootDir: templateRoot, cwd: templateRoot, io: equals.io }),
    ).toBe(1);
    expect(equals.out()).toContain('Unknown workspace package "=@repo/app"');

    const passthrough = createRecorder();
    expect(
      await runCli({ argv: ["status", "--", "-p=@repo/app", "--json"], commands, rootDir: templateRoot, cwd: templateRoot, io: passthrough.io }),
    ).toBe(2);
    expect(passthrough.err()).toContain('Unexpected positional argument "-p=@repo/app"');
  });
});
