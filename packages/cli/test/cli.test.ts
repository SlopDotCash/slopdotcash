import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { createSkillRegistryEmulator } from "@repo/platform/testing/emulate/skillRegistry";
import { commands, defineCommand, runCli, type CliIo } from "../src/index.ts";
import { runDeviceWith, type DeviceOps } from "../src/commands/device.ts";

const templateRoot = path.resolve(import.meta.dirname, "../../..");
const mainPath = path.resolve(import.meta.dirname, "../src/main.ts");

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

function parseJson(raw: string): unknown {
  return JSON.parse(raw) as unknown;
}

describe("project CLI", () => {
  test("lists registered commands in human and JSON help output", async () => {
    const human = createRecorder();
    expect(await runCli({ argv: ["--help"], commands, rootDir: templateRoot, cwd: templateRoot, io: human.io })).toBe(0);
    expect(human.out()).toContain("Usage: pnpm cli <command> [options]");
    expect(human.out()).toContain("status");

    const structured = createRecorder();
    expect(await runCli({ argv: ["help", "--json"], commands, rootDir: templateRoot, cwd: templateRoot, io: structured.io })).toBe(0);
    const helpPayload = parseJson(structured.out()) as {
      readonly ok: boolean;
      readonly command: string;
      readonly data: { readonly commands: readonly { readonly name: string }[] };
    };
    expect(helpPayload.ok).toBe(true);
    expect(helpPayload.command).toBe("help");
    expect(helpPayload.data.commands.map((cmd) => cmd.name)).toEqual(["status", "deploy", "device", "verify-live", "publish-skill", "test-fingerprint", "pr-gate", "review-fund", "treasury-report", "usd-invoice", "season-table", "emulate", "qa"]);

    const single = createRecorder();
    expect(await runCli({ argv: ["status", "--help", "--json"], commands, rootDir: templateRoot, cwd: templateRoot, io: single.io })).toBe(0);
    expect(parseJson(single.out())).toEqual({
      ok: true,
      command: "help",
      data: {
        name: "status",
        summary: "Inspect workspace packages, specs, and generated outputs",
        usage: "pnpm cli status [--package <name|path>] [--json]",
        flags: {
          package: {
            kind: "string",
            short: "p",
            description: "Filter to one workspace package by name or relative path",
          },
        },
      },
    });

    const named = createRecorder();
    expect(await runCli({ argv: ["help", "status", "--help"], commands, rootDir: templateRoot, cwd: templateRoot, io: named.io })).toBe(0);
    expect(named.out()).toContain("Usage: pnpm cli status [--package <name|path>] [--json]");

    const extra = createRecorder();
    expect(await runCli({ argv: ["help", "status", "extra"], commands, rootDir: templateRoot, cwd: templateRoot, io: extra.io })).toBe(2);
    expect(extra.err()).toContain('Unexpected positional argument "extra"');

    const passthrough = createRecorder();
    expect(await runCli({ argv: ["help", "--", "status"], commands, rootDir: templateRoot, cwd: templateRoot, io: passthrough.io })).toBe(0);
    expect(passthrough.out()).toContain("Usage: pnpm cli status [--package <name|path>] [--json]");

    const passthroughExtra = createRecorder();
    expect(await runCli({ argv: ["help", "status", "--", "extra"], commands, rootDir: templateRoot, cwd: templateRoot, io: passthroughExtra.io })).toBe(2);
    expect(passthroughExtra.err()).toContain('Unexpected positional argument "extra"');

    const secondMarker = createRecorder();
    expect(await runCli({ argv: ["help", "status", "--", "--", "extra"], commands, rootDir: templateRoot, cwd: templateRoot, io: secondMarker.io })).toBe(2);
    expect(secondMarker.err()).toContain('Unexpected "--" after the passthrough marker');

    const markerOnly = createRecorder();
    expect(await runCli({ argv: ["help", "--", "--"], commands, rootDir: templateRoot, cwd: templateRoot, io: markerOnly.io })).toBe(2);
    expect(markerOnly.err()).toContain('Unexpected "--" after the passthrough marker');

    const trailingMarker = createRecorder();
    expect(await runCli({ argv: ["help", "status", "--"], commands, rootDir: templateRoot, cwd: templateRoot, io: trailingMarker.io })).toBe(0);
    expect(trailingMarker.out()).toContain("Usage: pnpm cli status [--package <name|path>] [--json]");

    const passthroughTrailingMarker = createRecorder();
    expect(await runCli({ argv: ["help", "--", "status", "--"], commands, rootDir: templateRoot, cwd: templateRoot, io: passthroughTrailingMarker.io })).toBe(2);
    expect(passthroughTrailingMarker.err()).toContain('Unexpected "--" after the passthrough marker');

    const namedTrailingMarker = createRecorder();
    expect(await runCli({ argv: ["help", "status", "--", "--"], commands, rootDir: templateRoot, cwd: templateRoot, io: namedTrailingMarker.io })).toBe(2);
    expect(namedTrailingMarker.err()).toContain('Unexpected "--" after the passthrough marker');

    const extraBeforeMarker = createRecorder();
    expect(await runCli({ argv: ["help", "status", "extra", "--", "--"], commands, rootDir: templateRoot, cwd: templateRoot, io: extraBeforeMarker.io })).toBe(2);
    expect(extraBeforeMarker.err()).toContain('Unexpected positional argument "extra"');

    const markerBeforeTarget = createRecorder();
    expect(await runCli({ argv: ["help", "--", "--", "status"], commands, rootDir: templateRoot, cwd: templateRoot, io: markerBeforeTarget.io })).toBe(2);
    expect(markerBeforeTarget.err()).toContain('Unexpected "--" after the passthrough marker');
    expect(markerBeforeTarget.err()).not.toContain('Unexpected positional argument "status"');

    const extraJson = createRecorder();
    expect(await runCli({ argv: ["help", "status", "extra", "--json"], commands, rootDir: templateRoot, cwd: templateRoot, io: extraJson.io })).toBe(2);
    expect(parseJson(extraJson.out())).toEqual({
      ok: false,
      command: "help",
      error: 'Unexpected positional argument "extra". Pass one command name to "help".',
    });

    const unknownBeforeMarker = createRecorder();
    expect(await runCli({ argv: ["help", "extra", "--", "status"], commands, rootDir: templateRoot, cwd: templateRoot, io: unknownBeforeMarker.io })).toBe(2);
    expect(unknownBeforeMarker.err()).toContain('Unknown command "extra"');
    expect(unknownBeforeMarker.err()).not.toContain('Unexpected positional argument "status"');

    const unknownBeforeSecondMarker = createRecorder();
    expect(await runCli({ argv: ["help", "stauts", "--", "--"], commands, rootDir: templateRoot, cwd: templateRoot, io: unknownBeforeSecondMarker.io })).toBe(2);
    expect(unknownBeforeSecondMarker.err()).toContain('Unknown command "stauts"');
    expect(unknownBeforeSecondMarker.err()).not.toContain('Unexpected "--" after the passthrough marker');

    const helpFlagBeforeTarget = createRecorder();
    expect(await runCli({ argv: ["help", "--help", "status"], commands, rootDir: templateRoot, cwd: templateRoot, io: helpFlagBeforeTarget.io })).toBe(0);
    expect(helpFlagBeforeTarget.out()).toContain("Usage: pnpm cli status [--package <name|path>] [--json]");

    const jsonBeforeExtra = createRecorder();
    expect(await runCli({ argv: ["help", "status", "--json", "extra"], commands, rootDir: templateRoot, cwd: templateRoot, io: jsonBeforeExtra.io })).toBe(2);
    expect(parseJson(jsonBeforeExtra.out())).toEqual({
      ok: false,
      command: "help",
      error: 'Unexpected positional argument "extra". Pass one command name to "help".',
    });

    const dashTarget = createRecorder();
    expect(await runCli({ argv: ["help", "-x"], commands, rootDir: templateRoot, cwd: templateRoot, io: dashTarget.io })).toBe(2);
    expect(dashTarget.err()).toContain('Unknown command "-x"');

    const helpHelp = createRecorder();
    expect(await runCli({ argv: ["help", "help"], commands, rootDir: templateRoot, cwd: templateRoot, io: helpHelp.io })).toBe(2);
    expect(helpHelp.err()).toContain('Unknown command "help"');

    const helpHelpExtra = createRecorder();
    expect(await runCli({ argv: ["help", "help", "extra"], commands, rootDir: templateRoot, cwd: templateRoot, io: helpHelpExtra.io })).toBe(2);
    expect(helpHelpExtra.err()).toContain('Unknown command "help"');
    expect(helpHelpExtra.err()).not.toContain('Unexpected positional argument "extra"');
  });

  test("status inspects workspace packages and specs and supports filtering", async () => {
    const all = createRecorder();
    expect(await runCli({ argv: ["status", "--json"], commands, rootDir: templateRoot, cwd: templateRoot, io: all.io })).toBe(0);
    const parsed = parseJson(all.out()) as {
      readonly ok: boolean;
      readonly command: string;
      readonly data: {
        readonly project: string;
        readonly specs: readonly string[];
        readonly packages: readonly { readonly name: string; readonly path: string }[];
      };
    };
    expect(parsed.ok).toBe(true);
    expect(parsed.command).toBe("status");
    expect(parsed.data.specs).toContain("spec/index.md");
    expect(parsed.data.packages.map((pkg) => pkg.name)).toEqual(expect.arrayContaining(["@repo/app", "@repo/backend", "@repo/cli", "@repo/design-system", "@repo/frontend", "@repo/ui"]));

    const filtered = createRecorder();
    expect(await runCli({ argv: ["status", "-p", "@repo/app", "--json"], commands, rootDir: templateRoot, cwd: templateRoot, io: filtered.io })).toBe(0);
    const filteredParsed = parseJson(filtered.out()) as {
      readonly ok: boolean;
      readonly command: string;
      readonly data: {
        readonly packages: readonly { readonly name: string; readonly path: string }[];
      };
    };
    expect(filteredParsed.ok).toBe(true);
    expect(filteredParsed.command).toBe("status");
    expect(filteredParsed.data.packages.map((pkg) => ({ name: pkg.name, path: pkg.path }))).toEqual([
      { name: "@repo/app", path: "apps/app" },
    ]);

    const missing = createRecorder();
    expect(await runCli({ argv: ["status", "--package", "@repo/missing", "--json"], commands, rootDir: templateRoot, cwd: templateRoot, io: missing.io })).toBe(1);
    const missingParsed = parseJson(missing.out()) as { readonly ok: boolean; readonly command: string; readonly error: string };
    expect(missingParsed.ok).toBe(false);
    expect(missingParsed.command).toBe("status");
    expect(missingParsed.error).toContain("@repo/missing");
  });

  test("returns exit code 2 on unknown commands and unknown flags", async () => {
    const unknownCmd = createRecorder();
    expect(await runCli({ argv: ["nope"], commands, rootDir: templateRoot, cwd: templateRoot, io: unknownCmd.io })).toBe(2);
    expect(unknownCmd.err()).toContain('Unknown command "nope"');

    const unknownFlag = createRecorder();
    expect(await runCli({ argv: ["status", "--bogus", "--json"], commands, rootDir: templateRoot, cwd: templateRoot, io: unknownFlag.io })).toBe(2);
    expect(parseJson(unknownFlag.out())).toMatchObject({
      ok: false,
      command: "status",
    });

    const failing = defineCommand({
      name: "boom",
      summary: "Throws at runtime",
      run: () => {
        throw new Error("corrupt state");
      },
    });

    const textFailure = createRecorder();
    expect(await runCli({ argv: ["boom"], commands: [failing], rootDir: templateRoot, cwd: templateRoot, io: textFailure.io })).toBe(1);
    expect(textFailure.err()).toBe("error: corrupt state\n");

    const jsonFailure = createRecorder();
    expect(await runCli({ argv: ["boom", "--json"], commands: [failing], rootDir: templateRoot, cwd: templateRoot, io: jsonFailure.io })).toBe(1);
    expect(parseJson(jsonFailure.out())).toEqual({
      ok: false,
      command: "boom",
      error: "corrupt state",
    });
  });

  test("defineCommand parses typed flags and positionals for custom levers", async () => {
    const custom = defineCommand({
      name: "echo",
      summary: "Echo input",
      flags: {
        upper: { kind: "boolean", short: "u", description: "Uppercase output" },
        prefix: { kind: "string", description: "Prefix text" },
      },
      run: ({ flags, positionals }) => {
        const joined = positionals.join(" ");
        const body = flags.upper ? joined.toUpperCase() : joined;
        const text = flags.prefix ? `${flags.prefix}:${body}` : body;
        return { ok: true, data: { text }, lines: [text] };
      },
    });

    const recorded = createRecorder();
    expect(await runCli({
      argv: ["echo", "-u", "--prefix", "ok", "hello", "world"],
      commands: [custom],
      rootDir: templateRoot,
      cwd: templateRoot,
      io: recorded.io,
    })).toBe(0);
    expect(recorded.out()).toBe("ok:HELLO WORLD\n");

    const jsonAmbiguous = createRecorder();
    expect(await runCli({
      argv: ["echo", "--prefix", "--json", "hello"],
      commands: [custom],
      rootDir: templateRoot,
      cwd: templateRoot,
      io: jsonAmbiguous.io,
    })).toBe(2);
    expect(jsonAmbiguous.out()).toBe("");
    expect(jsonAmbiguous.err()).toContain("ambiguous");

    const helpAmbiguous = createRecorder();
    expect(await runCli({
      argv: ["echo", "--prefix", "--help", "hello"],
      commands: [custom],
      rootDir: templateRoot,
      cwd: templateRoot,
      io: helpAmbiguous.io,
    })).toBe(2);
    expect(helpAmbiguous.out()).toBe("");
    expect(helpAmbiguous.err()).toContain("ambiguous");

    const repeatedHelp = createRecorder();
    expect(await runCli({
      argv: ["echo", "-hh", "hello"],
      commands: [custom],
      rootDir: templateRoot,
      cwd: templateRoot,
      io: repeatedHelp.io,
    })).toBe(0);
    expect(repeatedHelp.out()).toContain("Usage: pnpm cli echo");
    expect(repeatedHelp.out()).not.toContain("hello");

    const combinedHelp = createRecorder();
    expect(await runCli({
      argv: ["echo", "-uh", "hello"],
      commands: [custom],
      rootDir: templateRoot,
      cwd: templateRoot,
      io: combinedHelp.io,
    })).toBe(0);
    expect(combinedHelp.out()).toContain("Usage: pnpm cli echo");
    expect(combinedHelp.out()).not.toContain("HELLO");

    const jsonLiteral = createRecorder();
    expect(await runCli({
      argv: ["echo", "--prefix=--json", "hello"],
      commands: [custom],
      rootDir: templateRoot,
      cwd: templateRoot,
      io: jsonLiteral.io,
    })).toBe(0);
    expect(jsonLiteral.out()).toBe("--json:hello\n");
  });

  test("test-fingerprint keys a package's tests by what they read, its declared testReads included", async () => {
    const fingerprint = async () => {
      const declared = createRecorder();
      expect(await runCli({ argv: ["test-fingerprint", "packages/cli", "--json"], commands, rootDir: templateRoot, cwd: templateRoot, io: declared.io })).toBe(0);
      return (parseJson(declared.out()) as { readonly data: { readonly package: string; readonly fingerprint: string; readonly receipt: string } }).data;
    };
    const before = await fingerprint();
    expect({ ...before, fingerprint: /^[0-9a-f]{64}$/.test(before.fingerprint) }).toEqual({
      package: "packages/cli",
      fingerprint: true,
      receipt: "packages/cli/.cache/test-result-normal.json",
    });
    const read = path.join(templateRoot, "spec", "test-fingerprint-probe.qnt");
    fs.writeFileSync(read, "module probe {}\n");
    try {
      expect((await fingerprint()).fingerprint).not.toBe(before.fingerprint);
    } finally {
      fs.rmSync(read);
    }

    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "test-fingerprint-"));
    try {
      execFileSync("git", ["init", "-q"], { cwd: scratch });
      fs.mkdirSync(path.join(scratch, "pkg"));
      fs.writeFileSync(path.join(scratch, "pkg", "package.json"), JSON.stringify({ name: "pkg", testReads: ["../outside"] }));
      const refused = createRecorder();
      expect(await runCli({ argv: ["test-fingerprint", "pkg", "--json"], commands, rootDir: scratch, cwd: scratch, io: refused.io })).toBe(1);
      expect(parseJson(refused.out())).toEqual({
        ok: false,
        command: "test-fingerprint",
        error: "pkg/package.json: testReads names no file or directory of the repository: ../outside.",
      });
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }

    const named = fs.mkdtempSync(path.join(templateRoot, ".tmp-test-fingerprint-"));
    const readsDir = fs.mkdtempSync(path.join(templateRoot, ".tmp-test-fingerprint-data-"));
    try {
      const pkg = path.relative(templateRoot, named);
      const readsRel = path.relative(templateRoot, readsDir);
      fs.writeFileSync(path.join(named, "package.json"), JSON.stringify({ name: "probe-pkg", testReads: [`${readsRel}/ignored.txt`, `${readsRel}/visible.txt`] }));
      fs.writeFileSync(path.join(readsDir, ".gitignore"), "ignored.txt\n");
      fs.writeFileSync(path.join(readsDir, "ignored.txt"), "ignored-v1\n");
      fs.writeFileSync(path.join(readsDir, "visible.txt"), "visible-v1\n");
      const fingerprintOf = async () => {
        const recorder = createRecorder();
        expect(await runCli({ argv: ["test-fingerprint", pkg, "--json"], commands, rootDir: templateRoot, cwd: templateRoot, io: recorder.io })).toBe(0);
        return (parseJson(recorder.out()) as { readonly data: { readonly fingerprint: string } }).data.fingerprint;
      };
      const first = await fingerprintOf();
      fs.writeFileSync(path.join(readsDir, "ignored.txt"), "ignored-v2\n");
      const second = await fingerprintOf();
      expect(second).not.toBe(first);
      fs.writeFileSync(path.join(readsDir, "visible.txt"), "visible-v2\n");
      expect(await fingerprintOf()).not.toBe(second);
    } finally {
      fs.rmSync(named, { recursive: true, force: true });
      fs.rmSync(readsDir, { recursive: true, force: true });
    }
  });

  test("pr-gate fails on uncited tests, broken citations and unformalized stories a change adds over its base, follows renames of tests and specs, and judges the head alone over an unreadable base", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-pr-gate-"));
    const git = (...args: string[]) => execFileSync("git", args, { cwd: scratch, stdio: "ignore" });
    const write = (file: string, text: string) => {
      fs.mkdirSync(path.dirname(path.join(scratch, file)), { recursive: true });
      fs.writeFileSync(path.join(scratch, file), text);
    };
    const gate = async (base: string) => {
      const recorder = createRecorder();
      const code = await runCli({ argv: ["pr-gate", "--base", base, "--json"], commands, rootDir: scratch, cwd: scratch, io: recorder.io });
      const { data, error } = parseJson(recorder.out()) as { readonly error?: string; readonly data?: { readonly added: readonly { readonly kind: string }[]; readonly unreadableBase?: string } };
      return { code, added: data?.added, unreadableBase: data?.unreadableBase, error: data ? undefined : error };
    };
    const spec = "# Probe\n\n## Story: Count\n\nA count starts at one.\n\n### A count is positive\n\n```quint\npure def positive(n: int): bool = n > 0\n```\n";
    const cited = 'import { expect, it } from "vitest";\nimport { count } from "../src/count.ts";\n\nit(\'counts (spec/index.md, "Story: Count")\', () => {\n  expect(count).toBe(1);\n});\n';
    try {
      git("-c", "init.defaultBranch=main", "init", "-q");
      git("config", "user.email", "test@example.com");
      git("config", "user.name", "Test");
      write("package.json", JSON.stringify({ name: "probe", private: true, type: "module" }));
      write("spec/index.md", spec);
      write("src/count.ts", "export const count = 1;\n");
      write("test/count.test.ts", cited);
      git("add", "-A");
      git("commit", "-q", "-m", "base");
      write("spec/index.md", `${spec}\n## Story: Undo\n\nA count can be undone.\n`);
      write("test/count.test.ts", `${cited}\nit("undoes", () => {\n  expect(count).toBe(1);\n});\n// spec/index.md, "A count is negative"\n`);
      git("commit", "-q", "-am", "change");
      expect(await gate("HEAD~1")).toEqual({
        code: 1,
        added: [
          { kind: "uncited", file: "test/count.test.ts", key: "test/count.test.ts", base: 0, head: 1, at: ["test/count.test.ts:8"], remedy: `cite the story or rule in the it or describe title, e.g. 'Check out (spec/index.md, "Story: Check out")'; fold the test into the journey that cites it; or propose deleting it` },
          { kind: "dangling", file: "test/count.test.ts", key: 'test/count.test.ts  spec/index.md, "A count is negative"', base: 0, head: 1, at: ['test/count.test.ts:11  spec/index.md, "A count is negative"'], remedy: "point the citation at the current heading" },
          { kind: "unformalized", file: "spec/index.md", key: "spec/index.md  ## Story: Undo  story has no rules", base: 0, head: 1, at: ["spec/index.md:13  Story: Undo"], remedy: "write one ### rule for each thing the story requires, or add a quint block that says what the prose says" },
        ],
      });
      git("mv", "test/count.test.ts", "test/counting.test.ts");
      git("commit", "-q", "-m", "rename");
      expect(await gate("HEAD~1")).toEqual({ code: 0, added: [] });
      expect(await gate("HEAD")).toEqual({ code: 0, added: [] });
      write("spec/tally.md", "# Tally\n\n### A tally is whole\n\n```quint\npure def whole(n: int): bool = n >= 0\n```\n");
      fs.appendFileSync(path.join(scratch, "test/counting.test.ts"), '// spec/tally.md, "No such heading"\n');
      git("add", "-A");
      git("commit", "-q", "-m", "tally");
      git("mv", "spec/tally.md", "spec/tallies.md");
      write("test/counting.test.ts", fs.readFileSync(path.join(scratch, "test/counting.test.ts"), "utf8").replace("spec/tally.md", "spec/tallies.md"));
      git("commit", "-q", "-am", "rename the spec");
      expect(await gate("HEAD~1")).toEqual({ code: 0, added: [] });
      write("spec/machine.md", spec);
      git("add", "-A");
      git("commit", "-q", "-m", "break");
      const brokenHead = await gate("HEAD~1");
      expect([brokenHead.code, brokenHead.error?.startsWith("cannot read the head: spec/machine.md: ")]).toEqual([2, true]);
      git("rm", "-q", "spec/machine.md");
      git("commit", "-q", "-m", "repair");
      const brokenBase = await gate("HEAD~1");
      expect([brokenBase.code, brokenBase.unreadableBase?.startsWith("spec/machine.md: "), brokenBase.added?.map((item) => item.kind)]).toEqual([1, true, ["uncited", "dangling", "dangling", "unformalized"]]);
      write("pnpm-workspace.yaml", "packages:\n  - \"pkgs/*\"\n");
      write("pkgs/probe/spec/index.md", spec);
      write("pkgs/probe/package.json", JSON.stringify({ name: "probe-pkg", private: true, scripts: { check: "node vibestack/spec.ts check" } }));
      const withProbe = await gate("HEAD~1");
      expect([withProbe.code, withProbe.added?.map((item) => item.kind)]).toEqual([1, ["uncited", "dangling", "dangling", "unformalized"]]);
      write("pkgs/probe/package.json", "\"name\": \"probe-pkg\",");
      const withBrokenProbe = await gate("HEAD~1");
      expect([withBrokenProbe.code, withBrokenProbe.added?.map((item) => item.kind)]).toEqual([1, ["uncited", "dangling", "dangling", "unformalized"]]);
      expect(fs.existsSync(path.join(scratch, ".cache", "pr-gate"))).toBe(true);
      expect(fs.readdirSync(path.join(scratch, ".cache", "pr-gate"))).toEqual([]);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });

  test("executes directly on Node 26 via src/main.ts", () => {
    const stdout = execFileSync(process.execPath, [mainPath, "status", "--json"], {
      cwd: templateRoot,
      encoding: "utf8",
    });
    const parsed = parseJson(stdout) as {
      readonly ok: boolean;
      readonly command: string;
      readonly data: {
        readonly packages: readonly { readonly name: string }[];
      };
    };
    expect(parsed.ok).toBe(true);
    expect(parsed.command).toBe("status");
    expect(parsed.data.packages.map((pkg) => pkg.name)).toContain("@repo/cli");
  });

  test("deploy rejects incompatible flags and verify-live probes live endpoints with JSON receipts", async () => {
    const conflict = createRecorder();
    expect(
      await runCli({
        argv: ["deploy", "--dry-run", "--destroy", "--json"],
        commands,
        rootDir: templateRoot,
        cwd: templateRoot,
        io: conflict.io,
      }),
    ).toBe(2);

    for (const argv of [
      ["deploy", "--verify", "--destroy", "--json"],
      ["deploy", "--verify", "--url", "https://example.invalid", "--destroy", "--json"],
      ["deploy", "--verify", "--dry-run", "--json"],
      ["deploy", "--verify", "--dry-run", "--url", "https://example.invalid", "--json"],
    ]) {
      const recorder = createRecorder();
      expect(
        await runCli({ argv, commands, rootDir: templateRoot, cwd: templateRoot, io: recorder.io }),
      ).toBe(2);
      expect(parseJson(recorder.out())).toMatchObject({
        ok: false,
        command: "deploy",
        error: "Cannot combine --verify with --dry-run or --destroy.",
      });
    }

    for (const [argv, message] of [
      [
        ["deploy", "production", "--json"],
        'Unexpected positional argument "production". Pass --stage <name> instead.',
      ],
      [
        ["deploy", "--destroy", "production", "--json"],
        'Unexpected positional argument "production". Pass --stage <name> instead.',
      ],
      [["deploy", "--url", "https://example.invalid", "--json"], "--url only takes effect with --verify."],
      [["deploy", "--destroy", "--url", "https://example.invalid", "--json"], "--url cannot be combined with --destroy or --dry-run."],
      [["deploy", "--dry-run", "--url", "https://example.invalid", "--json"], "--url cannot be combined with --destroy or --dry-run."],
      [["deploy", "--dry-run", "--url=", "--json"], "--url must not be empty."],
      [["deploy", "--verify", "--url=", "--json"], "--url must not be empty."],
      [["deploy", "--verify", "--url", "   ", "--json"], "--url must not be empty."],
      [
        ["deploy", "--verify", "--url", "http://user:pass@example.invalid", "--json"],
        'Invalid --url "http://user:pass@example.invalid".',
      ],
      [
        ["deploy", "--verify", "--url", "https://example.invalid/en", "--json"],
        'Invalid --url "https://example.invalid/en".',
      ],
      [
        ["deploy", "--verify", "--url", "https://example.invalid?x=1", "--json"],
        'Invalid --url "https://example.invalid?x=1".',
      ],
    ] as const) {
      const recorder = createRecorder();
      expect(
        await runCli({ argv: [...argv], commands, rootDir: templateRoot, cwd: templateRoot, io: recorder.io }),
      ).toBe(2);
      expect(parseJson(recorder.out())).toEqual({
        ok: false,
        command: "deploy",
        error: message,
      });
    }

    for (const [argv, message] of [
      [
        ["verify-live", "https://example.invalid", "--json"],
        'Unexpected positional argument "https://example.invalid". Pass --url <origin> instead.',
      ],
      [
        ["verify-live", "--stage", "staging", "https://example.invalid", "--json"],
        'Unexpected positional argument "https://example.invalid". Pass --url <origin> instead.',
      ],
    ] as const) {
      const recorder = createRecorder();
      expect(
        await runCli({ argv: [...argv], commands, rootDir: templateRoot, cwd: templateRoot, io: recorder.io }),
      ).toBe(2);
      expect(parseJson(recorder.out())).toEqual({
        ok: false,
        command: "verify-live",
        error: message,
      });
    }

    const missingUrl = createRecorder();
    expect(
      await runCli({
        argv: ["verify-live", "--json"],
        commands,
        rootDir: templateRoot,
        cwd: templateRoot,
        io: missingUrl.io,
      }),
    ).toBe(2);

    const manifestDirectory = createRecorder();
    expect(
      await runCli({
        argv: ["verify-live", "--url", "https://example.invalid", "--manifest", templateRoot, "--json"],
        commands,
        rootDir: templateRoot,
        cwd: templateRoot,
        io: manifestDirectory.io,
      }),
    ).toBe(1);
    expect(manifestDirectory.out()).toContain("Manifest path is not a file");

    for (const [flag, message] of [
      ["--stage=", "--stage must not be empty."],
      ["--identity-url=", "--identity-url must not be empty."],
      ["--manifest=", "--manifest must not be empty."],
    ] as const) {
      const emptyFlag = createRecorder();
      expect(
        await runCli({
          argv: ["verify-live", "--url", "https://example.invalid", flag, "--json"],
          commands,
          rootDir: templateRoot,
          cwd: templateRoot,
          io: emptyFlag.io,
        }),
      ).toBe(2);
      expect(parseJson(emptyFlag.out())).toEqual({
        ok: false,
        command: "verify-live",
        error: message,
      });
    }

    let identityAnswer: { readonly status: number; readonly body: unknown; readonly headers?: Readonly<Record<string, string>> } = {
      status: 400,
      body: { error: "invalid_request", message: "Invalid authorization link" },
      headers: { "x-content-type-options": "nosniff", "cache-control": "no-store" },
    };
    let sessionAnswer: { readonly status: number; readonly body: unknown; readonly headers?: Readonly<Record<string, string>> } = {
      status: 200,
      body: { session: null },
      headers: { "x-content-type-options": "nosniff", "cache-control": "no-store" },
    };
    const server = createServer((req, res) => {
      if (req.url === "/v1/oauth/authorize") {
        res.writeHead(identityAnswer.status, { "content-type": "application/json", ...identityAnswer.headers });
        res.end(JSON.stringify(identityAnswer.body));
        return;
      }
      if (req.url === "/api/v1/project-session") {
        res.writeHead(sessionAnswer.status, { "content-type": "application/json", ...sessionAnswer.headers });
        res.end(JSON.stringify(sessionAnswer.body));
        return;
      }
      if (req.url === "/" || req.url === "/SKILL.md") {
        res.writeHead(200, { "content-type": "text/plain", "x-content-type-options": "nosniff" });
        res.end("slop.cash ok");
        return;
      }
      if (req.url === "/.well-known/agent-skills/index.json") {
        res.writeHead(200, { "content-type": "application/json", "x-content-type-options": "nosniff" });
        res.end(JSON.stringify({ skills: [] }));
        return;
      }
      res.writeHead(404);
      res.end("not found");
    });

    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => resolve());
    });
    const address = server.address() as AddressInfo;
    const baseUrl = `http://127.0.0.1:${String(address.port)}`;

    try {
      const verifyDeploy = createRecorder();
      expect(
        await runCli({
          argv: ["deploy", "--verify", "--url", baseUrl, "--json"],
          commands,
          rootDir: templateRoot,
          cwd: templateRoot,
          io: verifyDeploy.io,
        }),
      ).toBe(0);
      const deployParsed = parseJson(verifyDeploy.out()) as {
        readonly ok: boolean;
        readonly data: { readonly receipt: { readonly ok: boolean; readonly probes: readonly { readonly url: string }[] } };
      };
      expect(deployParsed.ok).toBe(true);
      expect(deployParsed.data.receipt.ok).toBe(true);
      expect(deployParsed.data.receipt.probes.map((probe) => probe.url)).toEqual([
        `${baseUrl}/`,
        `${baseUrl}/SKILL.md`,
        `${baseUrl}/.well-known/agent-skills/index.json`,
        `${baseUrl}/api/v1/project-session`,
      ]);

      const verifyDeployTrailingSlash = createRecorder();
      expect(
        await runCli({
          argv: ["deploy", "--verify", "--url", `${baseUrl}/`, "--json"],
          commands,
          rootDir: templateRoot,
          cwd: templateRoot,
          io: verifyDeployTrailingSlash.io,
        }),
      ).toBe(0);
      const deployNormalized = parseJson(verifyDeployTrailingSlash.out()) as {
        readonly data: {
          readonly url: string;
          readonly receipt: { readonly baseUrl: string; readonly probes: readonly { readonly url: string }[] };
        };
      };
      expect(deployNormalized.data.url).toBe(baseUrl);
      expect(deployNormalized.data.receipt.baseUrl).toBe(baseUrl);
      expect(deployNormalized.data.receipt.probes.map((probe) => probe.url)).toEqual(deployParsed.data.receipt.probes.map((probe) => probe.url));

      const verifyLive = createRecorder();
      expect(
        await runCli({
          argv: ["verify-live", "--url", baseUrl, "--identity-url", baseUrl, "--json"],
          commands,
          rootDir: templateRoot,
          cwd: templateRoot,
          io: verifyLive.io,
        }),
      ).toBe(0);
      const liveParsed = parseJson(verifyLive.out()) as {
        readonly ok: boolean;
        readonly data: { readonly siteReceipt: { readonly ok: boolean }; readonly identityReceipt: { readonly ok: boolean } };
      };
      expect(liveParsed.ok).toBe(true);
      expect(liveParsed.data.siteReceipt.ok).toBe(true);
      expect(liveParsed.data.identityReceipt.ok).toBe(true);

      const verifyLiveWith = async (answer: { readonly status: number; readonly body: unknown; readonly headers?: Readonly<Record<string, string>> }) => {
        identityAnswer = { headers: { "x-content-type-options": "nosniff", "cache-control": "no-store" }, ...answer };
        const recorder = createRecorder();
        const exitCode = await runCli({
          argv: ["verify-live", "--url", baseUrl, "--identity-url", baseUrl, "--json"],
          commands,
          rootDir: templateRoot,
          cwd: templateRoot,
          io: recorder.io,
        });
        const parsed = parseJson(recorder.out()) as {
          readonly ok: boolean;
          readonly data: {
            readonly siteReceipt: { readonly ok: boolean };
            readonly identityReceipt: { readonly ok: boolean; readonly probes: readonly { readonly ok: boolean; readonly error?: string }[] };
          };
        };
        return { exitCode, parsed };
      };

      const wrongService = await verifyLiveWith({ status: 400, body: { error: "bad_request", message: "another service" } });
      expect(wrongService.exitCode).toBe(1);
      expect(wrongService.parsed.data.siteReceipt.ok).toBe(true);
      expect(wrongService.parsed.data.identityReceipt.ok).toBe(false);
      expect(wrongService.parsed.data.identityReceipt.probes[0]?.error).toContain("identity refusal");

      const unrouted = await verifyLiveWith({ status: 404, body: { error: "not_found" } });
      expect(unrouted.exitCode).toBe(1);
      expect(unrouted.parsed.data.siteReceipt.ok).toBe(true);
      expect(unrouted.parsed.data.identityReceipt.ok).toBe(false);
      expect(unrouted.parsed.data.identityReceipt.probes[0]?.error).toContain("expected HTTP 400, got 404");

      identityAnswer = { status: 400, body: { error: "invalid_request" }, headers: { "x-content-type-options": "nosniff", "cache-control": "no-store" } };
      sessionAnswer = { status: 200, body: { session: null }, headers: { "x-content-type-options": "nosniff", "cache-control": "public, max-age=60" } };
      const badCache = createRecorder();
      expect(
        await runCli({
          argv: ["verify-live", "--url", baseUrl, "--identity-url", baseUrl, "--json"],
          commands,
          rootDir: templateRoot,
          cwd: templateRoot,
          io: badCache.io,
        }),
      ).toBe(1);
    } finally {
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
      });
    }
  });

  test('treasury-report rebuilds a month from the public record (spec/settlement/treasuryPools.md, "Story: Fund sponsored pools from the treasury under seven rules"; spec/settlement/vaultDeposits.md, "A funders read that names a listed deposit continues the list after it")', async () => {
    const treasury = "0x96028De971a9D37404F5030F6284b40640E2D1a2";
    const outsider = "0x1111111111111111111111111111111111111111";
    const maintainer = "0x2222222222222222222222222222222222222222";
    const teamWallet = "0x3333333333333333333333333333333333333333";
    const usdg = "0x5fc5360d0400a0fd4f2af552add042d716f1d168";
    const otherToken = "0x0088ce7905025c4b5ea1d49ab6179b6aaadb3b9c";
    let transactions = 0;
    const deposit = (depositor: string, usd: number, depositedAt: string, asset = usdg) => {
      transactions += 1;
      const transactionId = `0x${transactions.toString(16).padStart(64, "0")}`;
      return { id: `robinhood-mainnet:${transactionId}:0`, network: "robinhood-mainnet", depositor, amountBase: String(usd * 1_000_000), assetAddress: asset, assetDecimals: 6, depositedAt };
    };
    const smallOutsiders = Array.from({ length: 60 }, (_, index) => deposit(outsider, 1, new Date(Date.parse("2027-01-12T00:00:00.000Z") + index * 60_000).toISOString()));
    const depositsOf: Readonly<Record<string, ReadonlyArray<ReturnType<typeof deposit>>>> = {
      alpha: [
        deposit(treasury, 3, "2027-06-10T12:00:00.000Z", otherToken),
        deposit(treasury.toLowerCase(), 10_000, "2027-01-25T12:00:00.000Z"),
        ...smallOutsiders,
        deposit(outsider, 9_940, "2027-01-10T12:00:00.000Z"),
        deposit(maintainer, 5_000, "2027-01-08T12:00:00.000Z"),
        deposit(treasury, 10_000, "2026-12-20T12:00:00.000Z"),
      ],
      beta: [deposit(treasury, 5_000, "2027-01-03T12:00:00.000Z"), deposit(outsider, 7, "2027-01-02T12:00:00.000Z", otherToken)],
      gamma: [deposit(treasury, 100, "2027-01-05T12:00:00.000Z")],
      delta: [
        deposit(treasury, 1_000, "2027-05-10T12:00:00.000Z"),
        deposit(teamWallet, 5_000, "2027-04-10T12:00:00.000Z"),
        deposit(outsider, 400, "2027-03-10T12:00:00.000Z"),
        deposit(outsider, 100, "2027-01-20T12:00:00.000Z"),
        deposit(treasury, 1_000, "2027-01-15T12:00:00.000Z"),
        deposit(treasury, 1_000, "2026-12-15T12:00:00.000Z"),
      ],
    };
    const record: Readonly<Record<string, unknown>> = {
      "/treasury-pools.json": {
        schemaVersion: "1",
        firstMonth: "2027-01",
        treasury: [treasury],
        teamWallets: [teamWallet],
        pools: [
          { projectId: "alpha", team: false, basis: "outside-match", fromMonth: "2027-01", throughMonth: null, insiders: [maintainer] },
          { projectId: "beta", team: true, basis: "task-licensing-consent", fromMonth: "2027-01", throughMonth: "2027-01", insiders: [] },
          { projectId: "delta", team: false, basis: "treasury-share", fromMonth: "2027-01", throughMonth: null, insiders: [] },
        ],
      },
      "/api/v1/pool-funding": { schema: "slop-pool-funding-v1", projects: [{ projectId: "alpha" }, { projectId: "gamma" }] },
      "/data/cycles/index.json": {
        schemaVersion: "1",
        generatedAt: "2027-02-10T00:00:00.000Z",
        cycles: [
          { projectId: "alpha", cycleId: "2027-01", kind: "monthly-pool", approvedAt: "2027-02-03T00:00:00.000Z", reward: { approvedMinor: "9800000000", paidMinor: "8330000000" } },
          { projectId: "alpha", cycleId: "2027-02", kind: "monthly-pool", approvedAt: null, reward: { approvedMinor: "0", paidMinor: "0" } },
        ],
      },
    };
    const depositReads: string[] = [];
    const server = createServer((req, res) => {
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      const project = /^\/api\/v1\/payments\/projects\/([a-z]+)\/deposits$/u.exec(url.pathname)?.[1];
      const listed = project === undefined ? undefined : depositsOf[project] ?? [];
      const before = url.searchParams.get("before");
      const start = listed === undefined || before === null ? 0 : listed.findIndex((row) => row.id === before) + 1;
      if (project !== undefined) depositReads.push(`${project}${before === null ? "" : "+"}`);
      const body = listed === undefined ? record[req.url ?? ""] : { projectId: project, deposits: listed.slice(start, start + 50), total: listed.length };
      res.writeHead(body === undefined ? 404 : 200, { "content-type": "application/json" });
      res.end(JSON.stringify(body ?? { error: "not_found" }));
    });
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => resolve());
    });
    const baseUrl = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-treasury-"));
    const reportFor = async (month: string) => {
      const report = createRecorder();
      const code = await runCli({ argv: ["treasury-report", "--month", month, "--url", baseUrl, "--json"], commands, rootDir: templateRoot, cwd: templateRoot, io: report.io });
      return { code, payload: parseJson(report.out()) as { readonly data: Record<string, unknown> } };
    };
    try {
      const february = await reportFor("2027-02");
      expect(february.code).toBe(0);
      expect(february.payload).toEqual({
        ok: true,
        command: "treasury-report",
        data: {
          month: "2027-02",
          firstMonth: "2027-01",
          programmeMonth: 2,
          complete: true,
          unpricedTreasury: 0,
          pools: [
            { project: "alpha", team: false, basis: "OutsideMatch", inRotation: true, treasuryMicro: 10_000_000_000, outsideMicro: 10_000_000_000, insiderMicro: 5_000_000_000, unpriced: 0, awardedMicro: 0, claimedMicro: 0, rotationKept: true, matchKept: true },
            { project: "beta", team: true, basis: "TaskLicensingConsent", inRotation: false, treasuryMicro: 5_000_000_000, outsideMicro: 0, insiderMicro: 0, unpriced: 1, awardedMicro: 0, claimedMicro: 0, rotationKept: false, matchKept: true },
            { project: "delta", team: false, basis: "TreasuryShare", inRotation: true, treasuryMicro: 1_000_000_000, outsideMicro: 100_000_000, insiderMicro: 0, unpriced: 0, awardedMicro: 0, claimedMicro: 0, rotationKept: true, matchKept: true },
          ],
          treasuryMicro: 16_100_000_000,
          outsideMicro: 10_100_000_000,
          awardedMicro: 0,
          claimedMicro: 0,
          strayMicro: 100_000_000,
          treasuryToDateMicro: 27_100_000_000,
          outsideToDateMicro: 10_100_000_000,
          awardedToDateMicro: 9_800_000_000,
          claimedToDateMicro: 8_330_000_000,
          teamToDateMicro: 5_000_000_000,
          budget: "Broken",
          teamShare: "Kept",
          rules: "Broken",
          verdict: "Pending",
          cyclesGeneratedAt: "2027-02-10T00:00:00.000Z",
        },
      });
      expect(depositReads.toSorted()).toEqual(["alpha", "alpha+", "beta", "delta", "gamma"]);

      const june = await reportFor("2027-06");
      expect(june.code).toBe(0);
      expect(june.payload.data).toMatchObject({
        programmeMonth: 6,
        complete: true,
        treasuryMicro: 1_000_000_000,
        treasuryToDateMicro: 28_100_000_000,
        outsideToDateMicro: 10_500_000_000,
        budget: "Kept",
        teamShare: "Kept",
        rules: "Broken",
        verdict: "Failed",
      });
      expect(june.payload.data.pools).toContainEqual({ project: "delta", team: false, basis: "TreasuryShare", inRotation: true, treasuryMicro: 1_000_000_000, outsideMicro: 0, insiderMicro: 0, unpriced: 0, awardedMicro: 0, claimedMicro: 0, rotationKept: false, matchKept: true });

      const july = await reportFor("2027-07");
      expect(july.code).toBe(0);
      expect(july.payload.data).toMatchObject({ programmeMonth: 7, complete: false, unpricedTreasury: 1, treasuryMicro: 0, budget: "Unknown", teamShare: "Unknown", verdict: "Pending" });

      for (const [argv, error] of [
        [["--month", "2027-13"], "Pass --month as a month written YYYY-MM."],
        [["--month", ""], "Pass --month as a month written YYYY-MM."],
        [["--month", "2027-02", "--registry", ""], "--registry must not be empty."],
      ] as const) {
        const usage = createRecorder();
        const code = await runCli({ argv: ["treasury-report", ...argv, "--url", baseUrl, "--json"], commands, rootDir: templateRoot, cwd: templateRoot, io: usage.io });
        expect([code, parseJson(usage.out())]).toEqual([2, { ok: false, command: "treasury-report", error }]);
      }

      const refused = createRecorder();
      const badRegistry = path.join(scratch, "treasury-pools.json");
      fs.writeFileSync(badRegistry, JSON.stringify({ schemaVersion: "1", firstMonth: null, treasury: [treasury], teamWallets: [], pools: [{ projectId: "alpha", team: false, basis: "none", fromMonth: "2027-01", throughMonth: null, insiders: [] }] }));
      expect(await runCli({ argv: ["treasury-report", "--month", "2027-02", "--url", baseUrl, "--registry", badRegistry, "--json"], commands, rootDir: templateRoot, cwd: templateRoot, io: refused.io })).toBe(1);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
      });
    }
  });

  test('season-table rebuilds a season from the public record (spec/points/seasons.md, "Story: Rank a season by accepted-work Points"; spec/points/seasons.md, "Story: Compare models and clients over a season"; spec/points/seasons.md, "A project counts in a season month only while its latest revision since the named one opts in"; spec/points/seasons.md, "A member\'s season Points are the counted accepted-work credit, less the recorded debits, of each counted project and month")', async () => {
    const hex = (text: string) => createHash("sha256").update(text).digest("hex");
    const members = { ada: "U_ada1", bob: "U_bob1", cy: "U_cy01", eve: "U_eve1", dee: "U_dee1" } as const;
    const revisions: { readonly sequence: number; readonly revision: unknown }[] = [];
    const award = (login: keyof typeof members, projectId: string, category: string, amount: number, occurredAt: string, sourceId: string, extra: { readonly sourceUrl?: string; readonly debit?: number; readonly reversedAt?: string } = {}) => {
      const sequence = revisions.length;
      revisions.push({
        sequence,
        revision: {
          id: hex(`revision ${String(sequence)}`),
          previous: null,
          recordedAt: "2027-03-02T00:00:00.000Z",
          sourceDigest: hex("source"),
          sourceRule: category === "slopbot-penalty" ? "slopbot-penalties-v1" : "slop-score-v2",
          award: { key: hex(`${login}:${projectId}:${category}:${sourceId}`), actor: { id: members[login], login }, projectId, category, amount, occurredAt, sourceId, sourceUrl: extra.sourceUrl ?? `https://github.com/o/${projectId}/pull/${String(sequence + 1)}`, workUnitId: `wu_${sourceId}`, provisional: false },
          ...(extra.debit === undefined ? {} : { penalty: { category: "low_value", debit: extra.debit, reversedAt: extra.reversedAt ?? null, reversal: extra.reversedAt === undefined ? null : "appeal_upheld" } }),
        },
      });
    };
    const review = (pull: number, id: number) => ({ sourceUrl: `https://github.com/o/alpha/pull/${String(pull)}#pullrequestreview-${String(id)}` });
    const transferredReview = (pull: number, id: number) => ({ sourceUrl: `https://github.com/new/alpha/pull/${String(pull)}#pullrequestreview-${String(id)}` });
    award("ada", "alpha", "merged-pull-request", 30, "2027-01-10T00:00:00.000Z", "PR_a1");
    award("ada", "alpha", "merged-pull-request", 40, "2027-01-10T00:00:00.000Z", "PR_a1");
    award("ada", "alpha", "substantive-review", 20, "2027-02-05T00:00:00.000Z", "PRR_a9", transferredReview(9, 1));
    award("ada", "alpha", "evaluated-contribution", 30, "2027-02-05T00:00:00.000Z", "EVAL_a9", review(9, 1));
    award("ada", "alpha", "substantive-review", 10, "2027-02-06T00:00:00.000Z", "PRR_b1", review(11, 5));
    award("ada", "alpha", "substantive-review", 15, "2027-02-07T00:00:00.000Z", "PRR_b2", transferredReview(11, 6));
    award("ada", "alpha", "slopbot-penalty", -20, "2027-02-08T00:00:00.000Z", "PEN_a1", { debit: 20 });
    award("ada", "alpha", "payout-received", 25, "2027-01-20T00:00:00.000Z", "PAY_a1");
    award("bob", "alpha", "merged-pull-request", 50, "2027-01-12T00:00:00.000Z", "PR_a2");
    award("bob", "alpha", "slopbot-penalty", -50, "2027-01-15T00:00:00.000Z", "PEN_b1", { debit: 80 });
    award("bob", "alpha", "merged-pull-request", 100, "2027-03-01T00:00:00.000Z", "PR_a3");
    award("cy", "beta", "merged-pull-request", 1000, "2027-01-05T00:00:00.000Z", "PR_b1");
    award("cy", "gamma", "merged-pull-request", 70, "2027-01-25T00:00:00.000Z", "PR_g0");
    award("cy", "gamma", "merged-pull-request", 40, "2027-02-02T00:00:00.000Z", "PR_g1");
    award("cy", "gamma", "trace-doubling", 40, "2027-02-02T00:00:00.000Z", "PR_g1");
    award("eve", "gamma", "merged-pull-request", 50, "2027-02-03T00:00:00.000Z", "PR_g2");
    award("eve", "gamma", "slopbot-penalty", 0, "2027-02-04T00:00:00.000Z", "PEN_e1", { debit: 30, reversedAt: "2027-02-05T00:00:00.000Z" });
    award("dee", "delta", "merged-pull-request", 999, "2027-01-03T00:00:00.000Z", "PR_d1");
    award("dee", "delta", "merged-pull-request", 500, "2027-02-15T00:00:00.000Z", "PR_d2");
    const shards = Array.from({ length: 16 }, (_, position) => JSON.stringify(revisions.filter((row) => row.sequence % 16 === position)));
    const manifest = (seasons?: boolean, repositories?: ReadonlyArray<{ readonly id: string; readonly aliases?: ReadonlyArray<string> }>) => JSON.stringify({ id: "x", ...(repositories === undefined ? {} : { repositories }), slopbot: seasons === undefined ? { automaticClosure: false } : { automaticClosure: false, seasons } });
    const published = [
      { projectId: "alpha", revision: 1, text: manifest(), createdAt: "2026-11-01T00:00:00.000Z" },
      { projectId: "alpha", revision: 2, text: manifest(true, [{ id: "o/alpha", aliases: ["new/alpha"] }]), createdAt: "2026-12-01T00:00:00.000Z" },
      { projectId: "beta", revision: 1, text: manifest(), createdAt: "2026-12-01T00:00:00.000Z" },
      { projectId: "gamma", revision: 3, text: manifest(true), createdAt: "2027-02-01T00:00:00.000Z" },
      { projectId: "delta", revision: 1, text: manifest(true), createdAt: "2026-12-01T00:00:00.000Z" },
      { projectId: "delta", revision: 2, text: manifest(), createdAt: "2027-02-10T00:00:00.000Z" },
      { projectId: "delta", revision: 3, text: manifest(true), createdAt: "2027-03-05T00:00:00.000Z" },
    ];
    const receipt = (projectId: string, revision: number, text: string) => ({ schemaVersion: "1", projectId, revision, manifestSha256: hex(text), manifestText: text });
    const pull = (id: string, repository: string, state: string, at: string, models: readonly string[], clients: readonly string[]) => ({ id, repository, number: 1, state, openedAt: at, outcomeAt: state === "open" ? null : at, actorId: members.ada, models, clients, signed: false });
    const opus = ["anthropic/claude-opus-5-5"];
    const claude = ["Claude-Code"];
    const snapshot = {
      generatedAt: "2027-03-02T00:00:00.000Z",
      window: { from: "2026-12-20T00:00:00.000Z", to: "2027-03-02T00:00:00.000Z" },
      repositories: [{ id: "o/alpha", projectId: "alpha" }, { id: "o/beta", projectId: "beta" }, { id: "o/gamma", projectId: "gamma" }],
      pullRequestOutcomes: [
        pull("PR_a1", "o/alpha", "merged", "2027-01-10T00:00:00.000Z", [...opus, "anthropic/unavailable"], claude),
        pull("PR_g1", "o/gamma", "merged", "2027-02-02T00:00:00.000Z", opus, claude),
        pull("PR_g0", "o/gamma", "merged", "2027-01-25T00:00:00.000Z", opus, claude),
        pull("PR_c1", "o/alpha", "closed", "2027-01-11T00:00:00.000Z", [...opus, "openai-codex/gpt-5"], claude),
        pull("PR_c2", "o/alpha", "closed", "2027-01-12T00:00:00.000Z", [...opus, "openai/gpt-5"], [" claude-code "]),
        pull("PR_c3", "o/gamma", "closed", "2027-02-12T00:00:00.000Z", opus, claude),
        pull("PR_o1", "o/alpha", "open", "2027-02-20T00:00:00.000Z", opus, claude),
        pull("PR_b1", "o/beta", "merged", "2027-01-05T00:00:00.000Z", opus, claude),
        pull("PR_a3", "o/alpha", "merged", "2027-03-01T00:00:00.000Z", opus, claude),
      ],
    };
    const season = { id: "season-0", theme: "Ship accepted work", fromMonth: "2027-01", throughMonth: "2027-02", projects: [{ projectId: "alpha", revision: 2 }, { projectId: "beta", revision: 1 }, { projectId: "gamma", revision: 3 }, { projectId: "delta", revision: 1 }] };
    const record: Record<string, unknown> = {
      "/seasons.json": { schemaVersion: "1", seasons: [season] },
      "/api/v1/project-revisions": { schemaVersion: "1", revisions: published.map((row) => ({ projectId: row.projectId, revision: row.revision, manifest: JSON.parse(row.text) as unknown, manifestSha256: hex(row.text), reason: "Owner revision", createdAt: row.createdAt })) },
      ...Object.fromEntries(published.filter((row) => row.createdAt < "2027-03-01" && !(row.projectId === "alpha" && row.revision === 1)).map((row) => [`/api/v1/project-revisions/${row.projectId}/${String(row.revision)}`, receipt(row.projectId, row.revision, row.text)])),
      "/data/points.json": { schemaVersion: "1", ruleVersion: "slop-points-v1", generatedAt: "2027-03-02T01:00:00.000Z", coverage: [], revisionCount: revisions.length, shards: shards.map((text, position) => ({ path: `/data/points/${position.toString(16)}.json`, sha256: hex(text), count: (JSON.parse(text) as unknown[]).length })) },
      "/data/leaderboard.json": snapshot,
    };
    let staleShards = 1;
    const server = createServer((req, res) => {
      const [pathname = "", query] = (req.url ?? "").split("?");
      const shard = /^\/data\/points\/([0-9a-f])\.json$/u.exec(pathname)?.[1];
      const stale = shard === "0" && query === undefined && staleShards > 0;
      if (stale) staleShards -= 1;
      const body = shard === undefined ? JSON.stringify(record[pathname] ?? null) : stale ? "[]" : shards[Number.parseInt(shard, 16)];
      res.writeHead(body === "null" ? 404 : 200, { "content-type": "application/json" });
      res.end(body);
    });
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => resolve());
    });
    const baseUrl = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-season-"));
    const tableFor = async (...extra: string[]) => {
      const report = createRecorder();
      const code = await runCli({ argv: ["season-table", "--season", "season-0", "--url", baseUrl, "--json", ...extra], commands, rootDir: templateRoot, cwd: templateRoot, io: report.io });
      return { code, payload: parseJson(report.out()) as { readonly data: Record<string, unknown>; readonly error?: string } };
    };
    try {
      const table = await tableFor();
      expect(staleShards).toBe(0);
      expect(table.code).toBe(0);
      expect(table.payload).toEqual({
        ok: true,
        command: "season-table",
        data: {
          season: { id: "season-0", theme: "Ship accepted work", fromMonth: "2027-01", throughMonth: "2027-02" },
          projects: [
            { projectId: "alpha", revision: 2, countedMonths: ["2027-01", "2027-02"] },
            { projectId: "beta", revision: 1, countedMonths: [] },
            { projectId: "gamma", revision: 3, countedMonths: ["2027-02"] },
            { projectId: "delta", revision: 1, countedMonths: ["2027-01"] },
          ],
          journal: { generatedAt: "2027-03-02T01:00:00.000Z", revisionCount: 19 },
          members: [
            { rank: 1, actor: { id: members.dee, login: "dee" }, points: 999 },
            { rank: 2, actor: { id: members.cy, login: "cy" }, points: 80 },
            { rank: 3, actor: { id: members.ada, login: "ada" }, points: 65 },
            { rank: 4, actor: { id: members.eve, login: "eve" }, points: 50 },
          ],
          tools: {
            coverage: "CoverageComplete",
            snapshotGeneratedAt: "2027-03-02T00:00:00.000Z",
            window: { from: "2026-12-20T00:00:00.000Z", to: "2027-03-02T00:00:00.000Z" },
            models: [{ rank: 1, name: "anthropic/claude-opus-5.5", points: 120, opened: 6, merged: 2, closed: 3, decided: 5, mergeRateBps: 4000 }],
            clients: [{ rank: 1, name: "claude-code", points: 120, opened: 6, merged: 2, closed: 3, decided: 5, mergeRateBps: 4000 }],
          },
        },
      });

      const withoutOutcomes = path.join(scratch, "leaderboard.json");
      fs.writeFileSync(withoutOutcomes, JSON.stringify({ ...snapshot, pullRequestOutcomes: undefined }));
      const unavailable = await tableFor("--leaderboard", withoutOutcomes);
      expect(unavailable.payload.data.tools).toMatchObject({ coverage: "CoverageUnavailable", models: [], clients: [] });

      record["/api/v1/project-revisions/gamma/3"] = { ...receipt("gamma", 3, manifest(true)), manifestText: manifest(false) };
      const tampered = await tableFor();
      expect(tampered.code).toBe(1);
      expect(tampered.payload.error).toBe("the receipt for gamma revision 3 does not match its digest");

      const published = await tableFor("--seasons", path.join(templateRoot, "apps/app/public/seasons.json"));
      expect(published.code).toBe(1);
      expect(published.payload.error).toBe("season season-0 is not in the seasons file");

      for (const [argv, error] of [
        [["--season", ""], "Pass --season <id>."],
        [["--season", "season-0", "--seasons", ""], "--seasons must not be empty."],
        [["--season", "season-0", "--leaderboard", ""], "--leaderboard must not be empty."],
      ] as const) {
        const usage = createRecorder();
        const code = await runCli({ argv: ["season-table", ...argv, "--url", baseUrl, "--json"], commands, rootDir: templateRoot, cwd: templateRoot, io: usage.io });
        expect([code, parseJson(usage.out())]).toEqual([2, { ok: false, command: "season-table", error }]);
      }
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
      });
    }
  });

  test("deploy enables --adopt by default for staging and production stages when --adopt is omitted", async () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-deploy-"));
    try {
      const binDir = path.join(tmpRoot, "node_modules", ".bin");
      fs.mkdirSync(binDir, { recursive: true });
      fs.writeFileSync(path.join(tmpRoot, "alchemy.run.ts"), "export default {};\n", "utf8");
      const argsLog = path.join(tmpRoot, "args.json");
      const stubScript = path.join(tmpRoot, "alchemy-stub.cjs");
      fs.writeFileSync(
        stubScript,
        `const fs = require("node:fs");\nfs.writeFileSync(${JSON.stringify(argsLog)}, JSON.stringify(process.argv.slice(2)));\nprocess.stdout.write("{}");\n`,
        "utf8",
      );
      if (process.platform === "win32") {
        fs.writeFileSync(
          path.join(binDir, "alchemy.cmd"),
          `@echo off\r\n"${process.execPath}" "${stubScript}" %*\r\n`,
          "utf8",
        );
      } else {
        fs.writeFileSync(
          path.join(binDir, "alchemy"),
          `#!/bin/sh\nexec "${process.execPath}" "${stubScript}" "$@"\n`,
          { mode: 0o755 },
        );
      }

      for (const [stage, expectedAdopt] of [
        ["staging", true],
        ["production", true],
        ["pr-42", false],
      ] as const) {
        const rec = createRecorder();
        const exitCode = await runCli({
          argv: ["deploy", "--stage", stage, "--dry-run", "--json"],
          commands,
          rootDir: tmpRoot,
          cwd: tmpRoot,
          io: rec.io,
        });
        expect(exitCode).toBe(0);
        const parsed = parseJson(rec.out()) as {
          readonly ok: boolean;
          readonly data: { readonly adopt: boolean; readonly stage: string };
        };
        expect(parsed.ok).toBe(true);
        expect(parsed.data.adopt).toBe(expectedAdopt);
        const invokedArgs = JSON.parse(fs.readFileSync(argsLog, "utf8")) as string[];
        expect(invokedArgs.includes("--adopt")).toBe(expectedAdopt);
      }
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  test("deploy refuses an empty --stage instead of running alchemy on the worktree dev stage", async () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-empty-stage-"));
    try {
      const binDir = path.join(tmpRoot, "node_modules", ".bin");
      fs.mkdirSync(binDir, { recursive: true });
      fs.writeFileSync(path.join(tmpRoot, "alchemy.run.ts"), "export default {};\n", "utf8");
      const argsLog = path.join(tmpRoot, "args.json");
      const stubScript = path.join(tmpRoot, "alchemy-stub.cjs");
      fs.writeFileSync(stubScript, `require("node:fs").writeFileSync(${JSON.stringify(argsLog)}, JSON.stringify(process.argv.slice(2)));\n`, "utf8");
      if (process.platform === "win32") {
        fs.writeFileSync(path.join(binDir, "alchemy.cmd"), `@echo off\r\n"${process.execPath}" "${stubScript}" %*\r\n`, "utf8");
      } else {
        fs.writeFileSync(path.join(binDir, "alchemy"), `#!/bin/sh\nexec "${process.execPath}" "${stubScript}" "$@"\n`, { mode: 0o755 });
      }

      for (const argv of [
        ["deploy", "--stage=", "--destroy"],
        ["deploy", "--stage", "", "--dry-run"],
        ["deploy", "-s", "   "],
      ]) {
        const recorder = createRecorder();
        expect(await runCli({ argv: [...argv, "--json"], commands, rootDir: tmpRoot, cwd: tmpRoot, io: recorder.io })).toBe(2);
        expect(parseJson(recorder.out())).toEqual({ ok: false, command: "deploy", error: "--stage must not be empty." });
      }
      expect(fs.existsSync(argsLog)).toBe(false);

      const named = createRecorder();
      expect(await runCli({ argv: ["deploy", "--stage", "pr-42", "--dry-run", "--json"], commands, rootDir: tmpRoot, cwd: tmpRoot, io: named.io })).toBe(0);
      expect(JSON.parse(fs.readFileSync(argsLog, "utf8")) as string[]).toContain("pr-42");
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  test("emulate refuses an empty --manifest instead of reading a directory as the manifest", async () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-empty-manifest-"));
    try {
      fs.mkdirSync(path.join(tmpRoot, "emulators"));
      fs.writeFileSync(path.join(tmpRoot, "emulators", "manifest.json"), '{"version":1,"entries":[]}\n');

      for (const argv of [
        ["emulate", "status", "--manifest", ""],
        ["emulate", "audit", "--manifest", "   "],
        ["emulate", "status", "--manifest="],
      ]) {
        const recorder = createRecorder();
        expect(await runCli({ argv: [...argv, "--json"], commands, rootDir: tmpRoot, cwd: tmpRoot, io: recorder.io })).toBe(2);
        expect(parseJson(recorder.out())).toEqual({ ok: false, command: "emulate", error: "--manifest must not be empty." });
      }
      const human = createRecorder();
      expect(await runCli({ argv: ["emulate", "status", "--manifest", ""], commands, rootDir: tmpRoot, cwd: tmpRoot, io: human.io })).toBe(2);
      expect(human.err()).toBe("error: --manifest must not be empty.\n");
      expect(human.out()).toBe("");

      const named = createRecorder();
      expect(
        await runCli({ argv: ["emulate", "status", "--manifest", "emulators/manifest.json", "--json"], commands, rootDir: tmpRoot, cwd: tmpRoot, io: named.io }),
      ).toBe(0);
      const status = parseJson(named.out()) as { ok: boolean; data: { manifestPath: string; exists: boolean } };
      expect(status.ok).toBe(true);
      expect(status.data).toMatchObject({ manifestPath: "emulators/manifest.json", exists: true });
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  test("emulate refuses extra positional arguments instead of silently discarding them", async () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-emulate-positional-"));
    try {
      fs.mkdirSync(path.join(tmpRoot, "emulators"));
      fs.writeFileSync(path.join(tmpRoot, "emulators", "manifest.json"), '{"version":1,"entries":[]}\n');
      for (const [argv, message] of [
        [["emulate", "audit", "extra", "--json"], 'Unexpected positional argument "extra".'],
        [["emulate", "status", "extra", "--json"], 'Unexpected positional argument "extra".'],
        [["emulate", "capture", "extra", "--json"], 'Unexpected positional argument "extra".'],
        [["emulate", "verify", "extra", "--json"], 'Unexpected positional argument "extra".'],
        [["emulate", "start", "svc-a", "svc-b", "--json"], 'Unexpected positional argument "svc-b".'],
        [["emulate", "stop", "svc-a", "svc-b", "--json"], 'Unexpected positional argument "svc-b".'],
        [["emulate", "ps", "svc-a", "svc-b", "--json"], 'Unexpected positional argument "svc-b".'],
        [
          ["emulate", "start", "--service", "svc-a", "svc-b", "--json"],
          'Unexpected positional argument "svc-b".',
        ],
        [
          ["emulate", "start", "--service", "svc-a", "svc-b", "svc-c", "--json"],
          'Unexpected positional argument "svc-b".',
        ],
      ] as const) {
        const recorder = createRecorder();
        expect(await runCli({ argv: [...argv], commands, rootDir: tmpRoot, cwd: tmpRoot, io: recorder.io })).toBe(2);
        expect(parseJson(recorder.out())).toEqual({ ok: false, command: "emulate", error: message });
      }
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  test("publish-skill validates, packages, dry-runs, and publishes global skills to registries offline", async () => {
    const validated = createRecorder();
    expect(
      await runCli({
        argv: ["publish-skill", "validate", "--skill", "all", "--json"],
        commands,
        rootDir: templateRoot,
        cwd: templateRoot,
        io: validated.io,
      }),
    ).toBe(0);
    const validatedPayload = parseJson(validated.out()) as {
      readonly ok: boolean;
      readonly command: string;
      readonly data: {
        readonly action: string;
        readonly commit: string;
        readonly skills: readonly {
          readonly name: string;
          readonly digest: string;
          readonly canonicalUrl: string;
          readonly revisionStatus: string;
        }[];
      };
    };
    expect(validatedPayload.ok).toBe(true);
    expect(validatedPayload.command).toBe("publish-skill");
    expect(validatedPayload.data.action).toBe("validate");
    expect(validatedPayload.data.commit).toMatch(/^[0-9a-f]{40}$/u);
    expect(validatedPayload.data.skills.map((skill) => skill.name)).toEqual(["slop", "slop-contributor", "slop-maintainer"]);
    expect(validatedPayload.data.skills.every((skill) => skill.digest.startsWith("sha256:"))).toBe(true);

    const dryRun = createRecorder();
    expect(
      await runCli({
        argv: ["publish-skill", "publish", "--skill", "slop-contributor", "--registry", "clawhub", "--dry-run", "--json"],
        commands,
        rootDir: templateRoot,
        cwd: templateRoot,
        io: dryRun.io,
      }),
    ).toBe(0);
    const dryRunPayload = parseJson(dryRun.out()) as {
      readonly ok: boolean;
      readonly data: {
        readonly dryRun: boolean;
        readonly registry: string;
        readonly endpoint: string;
        readonly tokenEnv: string;
        readonly receipts: readonly {
          readonly name: string;
          readonly published: boolean;
          readonly installCommand: string;
        }[];
      };
    };
    expect(dryRunPayload.ok).toBe(true);
    expect(dryRunPayload.data.dryRun).toBe(true);
    expect(dryRunPayload.data.registry).toBe("clawhub");
    expect(dryRunPayload.data.endpoint).toBe("https://clawhub.ai/api/v1/skills");
    expect(dryRunPayload.data.tokenEnv).toBe("CLAWHUB_TOKEN");
    expect(dryRunPayload.data.receipts).toHaveLength(1);
    expect(dryRunPayload.data.receipts[0]?.name).toBe("slop-contributor");
    expect(dryRunPayload.data.receipts[0]?.published).toBe(false);
    expect(dryRunPayload.data.receipts[0]?.installCommand).toBe("clawhub install slop-contributor");

    const insecure = createRecorder();
    expect(
      await runCli({
        argv: ["publish-skill", "publish", "--registry", "http://example.org/v1/skills", "--dry-run", "--json"],
        commands,
        rootDir: templateRoot,
        cwd: templateRoot,
        io: insecure.io,
      }),
    ).toBe(2);

    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-skill-pkg-"));
    const registry = await createSkillRegistryEmulator();
    registry.allowToken("test-registry-secret");
    const registryOrigin = registry.origin;
    const prevBase = process.env.CLAWHUB_BASE_URL;
    const prevToken = process.env.SLOP_TEST_REGISTRY_TOKEN;

    try {
      const packaged = createRecorder();
      expect(
        await runCli({
          argv: ["publish-skill", "package", "--skill", "slop-contributor", "--out", outDir, "--json"],
          commands,
          rootDir: templateRoot,
          cwd: templateRoot,
          io: packaged.io,
        }),
      ).toBe(0);
      const packagedPayload = parseJson(packaged.out()) as {
        readonly ok: boolean;
        readonly data: { readonly files: readonly string[] };
      };
      expect(packagedPayload.ok).toBe(true);
      expect(packagedPayload.data.files).toEqual([
        "index.json",
        "slop-contributor.skill.json",
        "slop-contributor/PROVENANCE.json",
        "slop-contributor/SKILL.md",
      ]);

      delete process.env.SLOP_TEST_REGISTRY_TOKEN;
      process.env.CLAWHUB_BASE_URL = registryOrigin;
      const missingToken = createRecorder();
      expect(
        await runCli({
          argv: ["publish-skill", "publish", "--registry", "clawhub", "--token-env", "SLOP_TEST_REGISTRY_TOKEN", "--json"],
          commands,
          rootDir: templateRoot,
          cwd: templateRoot,
          io: missingToken.io,
        }),
      ).toBe(1);
      expect(missingToken.out()).toContain("SLOP_TEST_REGISTRY_TOKEN");

      process.env.SLOP_TEST_REGISTRY_TOKEN = "test-registry-secret";
      const published = createRecorder();
      expect(
        await runCli({
          argv: ["publish-skill", "publish", "--registry", "clawhub", "--token-env", "SLOP_TEST_REGISTRY_TOKEN", "--json"],
          commands,
          rootDir: templateRoot,
          cwd: templateRoot,
          io: published.io,
        }),
      ).toBe(0);
      expect(published.out()).not.toContain("test-registry-secret");
      const publishedPayload = parseJson(published.out()) as {
        readonly ok: boolean;
        readonly data: {
          readonly receipts: readonly { readonly name: string; readonly published: boolean; readonly httpStatus: number }[];
        };
      };
      expect(publishedPayload.ok).toBe(true);
      expect(publishedPayload.data.receipts[0]?.published).toBe(true);
      expect(publishedPayload.data.receipts[0]?.httpStatus).toBe(201);
      expect(registry.requests.list({ method: "POST", path: "/api/v1/skills" })[0]?.headers.authorization).toBe(
        "Bearer test-registry-secret",
      );
      const fetched = await fetch(`${registryOrigin}/api/v1/skills/slop-contributor`);
      expect(fetched.status).toBe(200);
      const stored = (await fetched.json()) as { readonly name: string; readonly canonicalUrl: string };
      expect(stored.name).toBe("slop-contributor");
      expect(stored.canonicalUrl).toBe("https://slop.cash/contribute/SKILL.md");

      registry.setRejectStatus(500);
      const serverFailed = createRecorder();
      expect(
        await runCli({
          argv: ["publish-skill", "publish", "--registry", "clawhub", "--token-env", "SLOP_TEST_REGISTRY_TOKEN", "--json"],
          commands,
          rootDir: templateRoot,
          cwd: templateRoot,
          io: serverFailed.io,
        }),
      ).toBe(1);

      const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-skill-repo-"));
      try {
        execFileSync("git", ["-c", "init.defaultBranch=main", "init", "-q"], { cwd: scratch });
        execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: scratch });
        execFileSync("git", ["config", "user.name", "Test"], { cwd: scratch });
        fs.mkdirSync(path.join(scratch, "skills", "slop-contributor"), { recursive: true });
        fs.writeFileSync(
          path.join(scratch, "skills", "slop-contributor", "SKILL.md"),
          '---\nname: slop-contributor\ndescription: "Valid contributor skill"\n---\n\n# Slop\n',
        );
        execFileSync("git", ["add", "-A"], { cwd: scratch });
        execFileSync("git", ["commit", "-q", "-m", "init"], { cwd: scratch });
        fs.writeFileSync(
          path.join(scratch, "skills", "slop-contributor", "SKILL.md"),
          '---\nname: slop-contributor\ndescription: "Modified working-tree skill"\n---\n\n# Slop\n',
        );
        registry.setRejectStatus(null);
        const refusedWorkingTree = createRecorder();
        expect(
          await runCli({
            argv: ["publish-skill", "publish", "--registry", `${registryOrigin}/api/v1/skills`, "--token-env", "SLOP_TEST_REGISTRY_TOKEN", "--json"],
            commands,
            rootDir: scratch,
            cwd: scratch,
            io: refusedWorkingTree.io,
          }),
        ).toBe(1);
        expect(refusedWorkingTree.out()).toContain("working-tree");

        fs.writeFileSync(path.join(scratch, "skills", "slop-contributor", "extra.txt"), "stray\n");
        const refusedExtra = createRecorder();
        expect(
          await runCli({
            argv: ["publish-skill", "validate", "--json"],
            commands,
            rootDir: scratch,
            cwd: scratch,
            io: refusedExtra.io,
          }),
        ).toBe(1);
        expect(refusedExtra.out()).toContain("must contain only SKILL.md");
      } finally {
        fs.rmSync(scratch, { recursive: true, force: true });
      }
    } finally {
      if (prevBase === undefined) delete process.env.CLAWHUB_BASE_URL;
      else process.env.CLAWHUB_BASE_URL = prevBase;
      if (prevToken === undefined) delete process.env.SLOP_TEST_REGISTRY_TOKEN;
      else process.env.SLOP_TEST_REGISTRY_TOKEN = prevToken;
      await registry.stop();
      fs.rmSync(outDir, { recursive: true, force: true });
    }
  });

  test("device validates flags, reuses a running server, and drives iOS and Android targets", async () => {
    const httpsIos = createRecorder();
    expect(await runCli({ argv: ["device", "--https", "--ios", "--json"], commands, rootDir: templateRoot, cwd: templateRoot, io: httpsIos.io })).toBe(2);
    expect(parseJson(httpsIos.out())).toMatchObject({ ok: false, command: "device" });

    const badPort = createRecorder();
    expect(await runCli({ argv: ["device", "--port", "99999", "--json"], commands, rootDir: templateRoot, cwd: templateRoot, io: badPort.io })).toBe(2);

    for (const blank of ["", " "]) {
      const emptyApp = createRecorder();
      expect(await runCli({ argv: ["device", "--app", blank, "--json"], commands, rootDir: templateRoot, cwd: templateRoot, io: emptyApp.io })).toBe(2);
      expect(parseJson(emptyApp.out())).toEqual({ ok: false, command: "device", error: "--app must not be empty." });
    }
    const missingApp = createRecorder();
    expect(await runCli({ argv: ["device", "--app", "apps/missing", "--json"], commands, rootDir: templateRoot, cwd: templateRoot, io: missingApp.io })).toBe(1);
    expect(parseJson(missingApp.out())).toEqual({ ok: false, command: "device", error: "App path \"apps/missing\" does not exist." });

    const ctx = { rootDir: templateRoot, cwd: templateRoot, json: true, io: createRecorder().io };
    const appRealPath = fs.realpathSync(path.join(templateRoot, "apps/app"));
    const reversedCalls: Array<readonly [string, number]> = [];
    const openedAndroid: Array<readonly [string, string]> = [];
    const openedIos: Array<readonly [string, string]> = [];

    const makeOps = (overrides: Partial<DeviceOps> = {}): DeviceOps => ({
      platform: "darwin",
      lanAddresses: () => ["192.168.1.42"],
      probeAppDir: () => Promise.resolve(undefined),
      listAndroidDevices: () => ["emulator-5554"],
      adbReverse: (serial, port) => {
        reversedCalls.push([serial, port]);
        return { ok: true };
      },
      openAndroidUrl: (serial, url) => {
        openedAndroid.push([serial, url]);
        return { ok: true };
      },
      openIosUrl: (target, url) => {
        openedIos.push([target, url]);
        return { ok: true };
      },
      startServer: ({ port }) => Promise.resolve({ ok: true, port }),
      ...overrides,
    });

    const lanResult = await runDeviceWith(
      { flags: { app: undefined, host: undefined, port: "5173", https: false, ios: false, android: false, target: undefined, "dry-run": false } },
      ctx,
      makeOps(),
    );
    expect(lanResult.ok).toBe(true);
    expect(lanResult.data).toMatchObject({
      app: "apps/app",
      protocol: "http",
      port: 5173,
      localUrl: "http://127.0.0.1:5173/",
      networkUrls: ["http://192.168.1.42:5173/"],
      reused: false,
      adbReversed: ["emulator-5554"],
    });
    expect(reversedCalls).toEqual([["emulator-5554", 5173]]);

    const multiAndroid = await runDeviceWith(
      { flags: { app: undefined, host: "127.0.0.1", port: "5173", https: false, ios: false, android: true, target: undefined, "dry-run": false } },
      ctx,
      makeOps({ listAndroidDevices: () => ["emulator-5554", "emulator-5556"], probeAppDir: () => Promise.resolve(appRealPath) }),
    );
    expect(multiAndroid.ok).toBe(false);
    if (!multiAndroid.ok) {
      expect(multiAndroid.exitCode).toBe(2);
      expect(multiAndroid.message).toContain("--target");
    }

    const targetedAndroid = await runDeviceWith(
      { flags: { app: undefined, host: "127.0.0.1", port: "5173", https: false, ios: false, android: true, target: "emulator-5556", "dry-run": false } },
      ctx,
      makeOps({ listAndroidDevices: () => ["emulator-5554", "emulator-5556"], probeAppDir: () => Promise.resolve(appRealPath) }),
    );
    expect(targetedAndroid.ok).toBe(true);
    expect(targetedAndroid.data).toMatchObject({ reused: true, openedOn: "android", target: "emulator-5556" });
    expect(openedAndroid).toEqual([["emulator-5556", "http://127.0.0.1:5173/"]]);

    const iosResult = await runDeviceWith(
      { flags: { app: undefined, host: "127.0.0.1", port: "5173", https: false, ios: true, android: false, target: undefined, "dry-run": false } },
      ctx,
      makeOps({ probeAppDir: () => Promise.resolve(appRealPath) }),
    );
    expect(iosResult.ok).toBe(true);
    expect(iosResult.data).toMatchObject({ reused: true, openedOn: "ios", target: "booted" });
    expect(openedIos).toEqual([["booted", "http://127.0.0.1:5173/"]]);

    const badHostFlag = await runDeviceWith(
      { flags: { app: undefined, host: "--config=/tmp/evil.js", port: "5173", https: false, ios: false, android: false, target: undefined, "dry-run": true } },
      ctx,
      makeOps(),
    );
    expect(badHostFlag.ok).toBe(false);
    if (!badHostFlag.ok) expect(badHostFlag.exitCode).toBe(2);

    const badTargetFlag = await runDeviceWith(
      { flags: { app: undefined, host: "127.0.0.1", port: "5173", https: false, ios: true, android: false, target: "-malicious", "dry-run": true } },
      ctx,
      makeOps(),
    );
    expect(badTargetFlag.ok).toBe(false);
    if (!badTargetFlag.ok) expect(badTargetFlag.exitCode).toBe(2);

    const badIosTarget = await runDeviceWith(
      { flags: { app: undefined, host: "127.0.0.1", port: "5173", https: false, ios: true, android: false, target: "not-a-udid", "dry-run": true } },
      ctx,
      makeOps(),
    );
    expect(badIosTarget.ok).toBe(false);
    if (!badIosTarget.ok) expect(badIosTarget.exitCode).toBe(2);

    let stopped = false;
    const failedOpen = await runDeviceWith(
      { flags: { app: undefined, host: "127.0.0.1", port: "5173", https: false, ios: true, android: false, target: "booted", "dry-run": false } },
      ctx,
      makeOps({
        startServer: ({ port }) => Promise.resolve({ ok: true, port, stop: () => { stopped = true; } }),
        openIosUrl: () => ({ ok: false, error: "simulator unavailable" }),
      }),
    );
    expect(failedOpen.ok).toBe(false);
    expect(stopped).toBe(true);

    const symlinkRoot = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-device-root-"));
    const outsideDir = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-device-out-"));
    try {
      fs.writeFileSync(path.join(outsideDir, "package.json"), "{}\n", "utf8");
      fs.symlinkSync(outsideDir, path.join(symlinkRoot, "escaped-app"));
      const escaped = await runDeviceWith(
        { flags: { app: "escaped-app", host: "127.0.0.1", port: "5173", https: false, ios: false, android: false, target: undefined, "dry-run": true } },
        { ...ctx, rootDir: symlinkRoot, cwd: symlinkRoot },
        makeOps(),
      );
      expect(escaped.ok).toBe(false);
      if (!escaped.ok) expect(escaped.message).toContain("inside the workspace root");
    } finally {
      fs.rmSync(symlinkRoot, { recursive: true, force: true });
      fs.rmSync(outsideDir, { recursive: true, force: true });
    }
  });

  test('review-fund inspects and cryptographically verifies public giving reports and receipts (spec/settlement/reviewFund.md, "Story: Pay a flat fee for each qualifying review decision"; spec/settlement/reviewFund.md, "Settlement emits one receipt per counted decision, stops cleanly at cap or budget, and totals each maintainer\'s payouts")', async () => {
    const kernel = await import("@repo/settlement/kernels/reviewFundReport");
    const { ordinaryFeeBase } = await import("@repo/settlement/kernels/fees");
    const fund = {
      fundId: "pilot-fund",
      projectId: "demo",
      sponsorName: "Acme Foundation",
      network: "base-sepolia",
      chain: "base",
      vault: "0x555555555555555555555555555555555555abcd",
      assetAddress: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
      assetDecimals: 6,
      createdAt: "2026-12-15T12:00:00.000Z",
    } as const;
    const period = "2027-01";
    const makeReceipt = (entry: Omit<Parameters<typeof kernel.computeReceiptSha256>[2], "receiptSha256">) => {
      const placeholder = { ...entry, receiptSha256: "0".repeat(64) };
      return { ...entry, receiptSha256: kernel.computeReceiptSha256(fund, period, placeholder) };
    };
    const receipts = [
      makeReceipt({ sequence: 1, repository: "acme/demo", pullNumber: 1, outcome: "merged", decidedAt: "2027-01-05T10:00:00.000Z", authorLogin: "ext1", deciderGithubId: "101", deciderLogin: "alice", status: "paid", amountBase: "25000000" }),
      makeReceipt({ sequence: 2, repository: "acme/demo", pullNumber: 2, outcome: "closed", decidedAt: "2027-01-06T10:00:00.000Z", authorLogin: "ext2", deciderGithubId: "101", deciderLogin: "alice", status: "paid", amountBase: "25000000" }),
      makeReceipt({ sequence: 3, repository: "acme/demo", pullNumber: 3, outcome: "closed", decidedAt: "2027-01-07T10:00:00.000Z", authorLogin: "ext3", deciderGithubId: "101", deciderLogin: "alice", status: "stopped_at_maintainer_cap", amountBase: "0" }),
    ];
    const baseReport = {
      schemaVersion: "1" as const,
      fund,
      period,
      termsSequence: 1,
      feePerDecisionBase: "25000000",
      maintainerCapBase: "50000000",
      monthlyBudgetBase: "75000000",
      totalPaidBase: "50000000",
      counts: { counted: 3, paid: 2, stoppedAtMaintainerCap: 1, stoppedAtFundBudget: 0, excluded: 0 },
      decisionsSha256: "b".repeat(64),
      reportSha256: "0".repeat(64),
      settledAt: "2027-02-01T12:00:00.000Z",
      receipts,
      nextAfter: null,
      payouts: [],
    };
    const reportSha256 = kernel.computeReportSha256(baseReport);
    const aliceFee = ordinaryFeeBase(50000000n);
    const payouts = [{
      githubUserId: "101",
      githubLogin: "alice",
      decisions: 3,
      paidDecisions: 2,
      grossBase: "50000000",
      feeBase: aliceFee.toString(),
      netBase: (50000000n - aliceFee).toString(),
      sourceDigest: kernel.computePayoutSourceDigest(fund.fundId, period, "101", "50000000", reportSha256),
      state: "paid" as const,
      paidTransaction: "0xpaidtx01",
    }];
    const fullReport = { ...baseReport, reportSha256, payouts };
    const secondReceipt = receipts[1];
    if (secondReceipt === undefined) throw new Error("expected second receipt");
    const tamperedReport = { ...fullReport, receipts: [receipts[0], { ...secondReceipt, amountBase: "1" }, receipts[2]] };

    const server = createServer((req, res) => {
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      res.setHeader("content-type", "application/json");
      if (url.pathname === "/api/v1/payments/projects/demo/review-funds") {
        res.end(JSON.stringify({
          schemaVersion: "1",
          projectId: "demo",
          funds: [{
            fund,
            currentTerms: { sequence: 1, feePerDecisionBase: "25000000", maintainerCapBase: "50000000", monthlyBudgetBase: "75000000", effectiveFromPeriod: "2027-01", createdAt: "2026-12-15T12:00:00.000Z" },
            months: [{ period, feePerDecisionBase: "25000000", maintainerCapBase: "50000000", monthlyBudgetBase: "75000000", totalPaidBase: "50000000", countedDecisions: 3, paidDecisions: 2, cappedDecisions: 1, budgetStoppedDecisions: 0, excludedDecisions: 0, decisionsSha256: "b".repeat(64), reportSha256, settledAt: "2027-02-01T12:00:00.000Z" }],
          }],
        }));
        return;
      }
      if (url.pathname === "/api/v1/payments/projects/demo/review-funds/pilot-fund/months/2027-01") {
        const after = Number(url.searchParams.get("after") ?? "0");
        if (after === 0) {
          res.end(JSON.stringify({ ...fullReport, receipts: receipts.slice(0, 2), nextAfter: 2 }));
        } else {
          res.end(JSON.stringify({ ...fullReport, receipts: receipts.slice(2), nextAfter: null }));
        }
        return;
      }
      if (url.pathname === "/api/v1/payments/projects/demo/review-funds/tampered-fund/months/2027-01") {
        res.end(JSON.stringify(tamperedReport));
        return;
      }
      if (url.pathname === "/api/v1/payments/projects/demo/review-funds/pilot-fund/months/2027-01/receipts/2") {
        res.end(JSON.stringify({ schemaVersion: "1", fund, period, reportSha256, receipt: receipts[1] }));
        return;
      }
      res.statusCode = 404;
      res.end(JSON.stringify({ error: "not_found" }));
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    if (address === null || typeof address === "string") throw new Error("expected tcp address");
    const baseUrl = `http://127.0.0.1:${String(address.port)}`;
    try {
      const listed = createRecorder();
      expect(await runCli({ argv: ["review-fund", "list", "--project", "demo", "--url", baseUrl, "--json"], commands, rootDir: templateRoot, cwd: templateRoot, io: listed.io })).toBe(0);
      const listJson = parseJson(listed.out()) as { readonly ok: boolean; readonly data: { readonly funds: ReadonlyArray<{ readonly fund: { readonly fundId: string } }> } };
      expect(listJson.ok).toBe(true);
      expect(listJson.data.funds[0]?.fund.fundId).toBe("pilot-fund");

      const reported = createRecorder();
      expect(await runCli({ argv: ["review-fund", "report", "--project", "demo", "--fund", "pilot-fund", "--month", "2027-01", "--url", baseUrl, "--json"], commands, rootDir: templateRoot, cwd: templateRoot, io: reported.io })).toBe(0);
      const reportJson = parseJson(reported.out()) as { readonly ok: boolean; readonly data: { readonly ok: boolean; readonly report: { readonly receipts: ReadonlyArray<unknown> } } };
      expect(reportJson.ok).toBe(true);
      expect(reportJson.data.ok).toBe(true);
      expect(reportJson.data.report.receipts).toHaveLength(3);

      const receipted = createRecorder();
      expect(await runCli({ argv: ["review-fund", "receipt", "--project", "demo", "--fund", "pilot-fund", "--month", "2027-01", "--sequence", "2", "--url", baseUrl, "--json"], commands, rootDir: templateRoot, cwd: templateRoot, io: receipted.io })).toBe(0);
      const receiptJson = parseJson(receipted.out()) as { readonly ok: boolean; readonly data: { readonly ok: boolean; readonly receipt: { readonly receipt: { readonly outcome: string; readonly amountBase: string } } } };
      expect(receiptJson.ok).toBe(true);
      expect(receiptJson.data.ok).toBe(true);
      expect(receiptJson.data.receipt.receipt.outcome).toBe("closed");
      expect(receiptJson.data.receipt.receipt.amountBase).toBe("25000000");

      const tampered = createRecorder();
      expect(await runCli({ argv: ["review-fund", "report", "--project", "demo", "--fund", "tampered-fund", "--month", "2027-01", "--url", baseUrl, "--json"], commands, rootDir: templateRoot, cwd: templateRoot, io: tampered.io })).toBe(1);
      const tamperedJson = parseJson(tampered.out()) as { readonly ok: boolean; readonly data: { readonly ok: boolean; readonly violations: readonly string[] } };
      expect(tamperedJson.ok).toBe(false);
      expect(tamperedJson.data.ok).toBe(false);
      expect(tamperedJson.data.violations.length).toBeGreaterThan(0);

      const badArgs = createRecorder();
      expect(await runCli({ argv: ["review-fund", "bad-subcmd", "--project", "demo", "--json"], commands, rootDir: templateRoot, cwd: templateRoot, io: badArgs.io })).toBe(2);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  test("emulate and qa commands delegate structured JSON output cleanly", async () => {
    const emulateStatus = createRecorder();
    expect(await runCli({ argv: ["emulate", "status", "--json"], commands, rootDir: templateRoot, cwd: templateRoot, io: emulateStatus.io })).toBe(0);
    const emulateParsed = parseJson(emulateStatus.out()) as { readonly ok: boolean; readonly command: string };
    expect(emulateParsed.ok).toBe(true);
    expect(emulateParsed.command).toBe("emulate");

    const qaStatus = createRecorder();
    expect(await runCli({ argv: ["qa", "status", "--summary", "--json"], commands, rootDir: templateRoot, cwd: templateRoot, io: qaStatus.io })).toBe(0);
    const qaParsed = parseJson(qaStatus.out()) as { readonly ok: boolean; readonly command: string };
    expect(qaParsed.ok).toBe(true);
    expect(qaParsed.command).toBe("qa");
  });

  test('usd-invoice drives operator issue, payment, funding link, refund, void, inspect, and public attributions with JSON output and without echoing secrets (spec/settlement/usdInvoices.md, "Story: Record off-chain USD invoices, funding gaps, vault links and refunds"; spec/settlement/usdInvoices.md, "Story: Expose only vault-funded invoices in public "Funded by" receipts")', async () => {
    const received: Array<{ readonly method: string; readonly url: string; readonly cookie: string | undefined; readonly origin: string | undefined; readonly body: unknown }> = [];
    const server = createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on("data", (chunk: Buffer) => chunks.push(chunk));
      req.on("end", () => {
        const raw = Buffer.concat(chunks).toString("utf8");
        const parsed: unknown = raw.length > 0 ? JSON.parse(raw) : undefined;
        received.push({
          method: req.method ?? "GET",
          url: req.url ?? "/",
          cookie: req.headers.cookie,
          origin: req.headers.origin,
          body: parsed,
        });
        res.setHeader("content-type", "application/json");
        if (req.method === "POST" && req.url === "/api/v1/operator/usd-invoices") {
          res.statusCode = 201;
          res.end(JSON.stringify({ id: 7, invoiceNumber: "INV-2026-0007", status: "Issued" }));
          return;
        }
        if (req.method === "POST" && req.url === "/api/v1/operator/usd-invoices/7/payment") {
          res.statusCode = 200;
          res.end(JSON.stringify({ id: 7, status: "PaidAwaitingFunding", fundingDeadlineAt: "2026-12-07T00:00:00.000Z" }));
          return;
        }
        if (req.method === "POST" && req.url === "/api/v1/operator/usd-invoices/7/vault-funding") {
          res.statusCode = 200;
          res.end(JSON.stringify({ id: 7, status: "VaultFunded", deposit: { network: "base-mainnet", vault: "0x4444", txId: "0xaaaa", eventIndex: 0 } }));
          return;
        }
        if (req.method === "GET" && req.url === "/api/v1/operator/usd-invoices/7") {
          res.statusCode = 200;
          res.end(JSON.stringify({
            invoice: { id: 7, invoiceNumber: "INV-2026-0007", projectId: "eliza", programmeKind: "sponsor-programme", funderName: "Acme Foundation", amountCents: 500000, status: "vault_funded", withinGap: false, gapOverdue: false },
            events: [
              { eventType: "issued", actorGithubId: "9101", occurredAt: "2026-12-06T00:00:00.000Z" },
              { eventType: "payment_recorded", actorGithubId: "9101", occurredAt: "2026-12-06T00:05:00.000Z" },
              { eventType: "vault_funded", actorGithubId: "9101", occurredAt: "2026-12-06T00:10:00.000Z" },
            ],
          }));
          return;
        }
        if (req.method === "GET" && req.url === "/api/v1/operator/usd-invoices?project=eliza&status=vault_funded") {
          res.statusCode = 200;
          res.end(JSON.stringify({
            invoices: [{ id: 7, invoiceNumber: "INV-2026-0007", projectId: "eliza", funderName: "Acme Foundation", amountCents: 500000, status: "vault_funded" }],
          }));
          return;
        }
        if (req.method === "POST" && req.url === "/api/v1/operator/usd-invoices/8/refund-request") {
          res.statusCode = 200;
          res.end(JSON.stringify({ id: 8, status: "RefundRequested" }));
          return;
        }
        if (req.method === "POST" && req.url === "/api/v1/operator/usd-invoices/8/refund-complete") {
          res.statusCode = 200;
          res.end(JSON.stringify({ id: 8, status: "Refunded" }));
          return;
        }
        if (req.method === "POST" && req.url === "/api/v1/operator/usd-invoices/9/void") {
          res.statusCode = 200;
          res.end(JSON.stringify({ id: 9, status: "Voided" }));
          return;
        }
        if (req.method === "GET" && req.url === "/api/v1/payments/projects/eliza/invoice-attributions") {
          res.statusCode = 200;
          res.end(JSON.stringify({
            projectId: "eliza",
            attributions: [{
              invoiceId: 7,
              invoiceNumber: "INV-2026-0007",
              projectId: "eliza",
              programmeKind: "sponsor-programme",
              funderName: "Acme Foundation",
              funderUrl: "https://acme.example",
              amountCents: 500000,
              currency: "USD",
              deposit: { network: "base-mainnet", vault: "0x4444", transactionId: "0xaaaa", eventIndex: 0 },
              fundedAt: "2026-12-06T00:10:00.000Z",
            }],
            servedAt: "2026-12-06T00:12:00.000Z",
          }));
          return;
        }
        if (req.method === "GET" && req.url === "/api/v1/payments/projects/eliza/deposits") {
          res.statusCode = 200;
          res.end(JSON.stringify({
            projectId: "eliza",
            deposits: [{
              id: "base-mainnet:0xaaaa:0",
              projectId: "eliza",
              network: "base-mainnet",
              chain: "base",
              vault: "0x4444",
              depositor: "0x4444",
              githubLogin: null,
              amountBase: "5000000000",
              assetAddress: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
              assetDecimals: 6,
              transactionId: "0xaaaa",
              depositedAt: "2026-12-06T00:08:00.000Z",
              invoiceAttribution: {
                invoiceId: 7,
                invoiceNumber: "INV-2026-0007",
                programmeKind: "sponsor-programme",
                funderName: "Acme Foundation",
                funderUrl: "https://acme.example",
                amountCents: 500000,
                currency: "USD",
                fundedAt: "2026-12-06T00:10:00.000Z",
              },
            }],
            total: 1,
            servedAt: "2026-12-06T00:12:00.000Z",
          }));
          return;
        }
        res.statusCode = 404;
        res.end(JSON.stringify({ error: "not_found" }));
      });
    });

    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const address = server.address() as AddressInfo;
    const origin = `http://127.0.0.1:${String(address.port)}`;
    const secretCookie = "slop_session=super-secret-cookie-token";
    const secretWire = "fedwire-secret-wire-999";
    const secretRefund = "fedwire-secret-refund-888";

    try {
      const missingCookie = createRecorder();
      const prevCookie = process.env.SLOP_OPERATOR_COOKIE;
      delete process.env.SLOP_OPERATOR_COOKIE;
      try {
        expect(await runCli({ argv: ["usd-invoice", "list", "--url", origin, "--json"], commands, rootDir: templateRoot, cwd: templateRoot, io: missingCookie.io })).toBe(2);
      } finally {
        if (prevCookie !== undefined) process.env.SLOP_OPERATOR_COOKIE = prevCookie;
      }

      const issued = createRecorder();
      expect(await runCli({
        argv: ["usd-invoice", "issue", "--url", origin, "--cookie", secretCookie, "--id", "7", "--invoice-number", "INV-2026-0007", "--project", "eliza", "--programme", "sponsor-programme", "--funder-name", "Acme Foundation", "--funder-url", "https://acme.example", "--amount-cents", "500000", "--gap-limit-seconds", "86400", "--json"],
        commands,
        rootDir: templateRoot,
        cwd: templateRoot,
        io: issued.io,
      })).toBe(0);
      expect(issued.out()).not.toContain(secretCookie);

      const paid = createRecorder();
      expect(await runCli({
        argv: ["usd-invoice", "record-payment", "--url", origin, "--cookie", secretCookie, "--id", "7", "--payment-ref", secretWire, "--json"],
        commands,
        rootDir: templateRoot,
        cwd: templateRoot,
        io: paid.io,
      })).toBe(0);
      expect(paid.out()).not.toContain(secretWire);
      expect(paid.out()).not.toContain(secretCookie);

      const linked = createRecorder();
      expect(await runCli({
        argv: ["usd-invoice", "link-funding", "--url", origin, "--cookie", secretCookie, "--id", "7", "--network", "base-mainnet", "--vault", "0x4444", "--tx-id", "0xaaaa", "--event-index", "0", "--json"],
        commands,
        rootDir: templateRoot,
        cwd: templateRoot,
        io: linked.io,
      })).toBe(0);

      const inspected = createRecorder();
      expect(await runCli({
        argv: ["usd-invoice", "inspect", "--url", origin, "--cookie", secretCookie, "--id", "7", "--json"],
        commands,
        rootDir: templateRoot,
        cwd: templateRoot,
        io: inspected.io,
      })).toBe(0);
      const inspectedPayload = parseJson(inspected.out()) as { readonly ok: boolean; readonly data: { readonly events: readonly unknown[] } };
      expect(inspectedPayload.ok).toBe(true);
      expect(inspectedPayload.data.events).toHaveLength(3);

      const listed = createRecorder();
      expect(await runCli({
        argv: ["usd-invoice", "list", "--url", origin, "--cookie", secretCookie, "--project", "eliza", "--status", "vault_funded", "--json"],
        commands,
        rootDir: templateRoot,
        cwd: templateRoot,
        io: listed.io,
      })).toBe(0);

      const reqRefund = createRecorder();
      expect(await runCli({
        argv: ["usd-invoice", "request-refund", "--url", origin, "--cookie", secretCookie, "--id", "8", "--json"],
        commands,
        rootDir: templateRoot,
        cwd: templateRoot,
        io: reqRefund.io,
      })).toBe(0);

      const compRefund = createRecorder();
      expect(await runCli({
        argv: ["usd-invoice", "complete-refund", "--url", origin, "--cookie", secretCookie, "--id", "8", "--refund-ref", secretRefund, "--json"],
        commands,
        rootDir: templateRoot,
        cwd: templateRoot,
        io: compRefund.io,
      })).toBe(0);
      expect(compRefund.out()).not.toContain(secretRefund);

      const voided = createRecorder();
      expect(await runCli({
        argv: ["usd-invoice", "void", "--url", origin, "--cookie", secretCookie, "--id", "9", "--json"],
        commands,
        rootDir: templateRoot,
        cwd: templateRoot,
        io: voided.io,
      })).toBe(0);

      const attributions = createRecorder();
      expect(await runCli({
        argv: ["usd-invoice", "attributions", "--url", origin, "--project", "eliza", "--json"],
        commands,
        rootDir: templateRoot,
        cwd: templateRoot,
        io: attributions.io,
      })).toBe(0);
      const attrPayload = parseJson(attributions.out()) as { readonly ok: boolean; readonly data: { readonly linkedDepositCount: number; readonly attributions: readonly unknown[] } };
      expect(attrPayload.ok).toBe(true);
      expect(attrPayload.data.linkedDepositCount).toBe(1);
      expect(attrPayload.data.attributions).toHaveLength(1);

      const postRequests = received.filter((item) => item.method === "POST");
      expect(postRequests.every((item) => item.origin === origin && item.cookie === secretCookie)).toBe(true);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
