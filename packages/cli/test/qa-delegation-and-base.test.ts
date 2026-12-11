import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { planQa, runQaCommand } from "vibestack/qa";
import { commands, runCli, type CliIo } from "../src/index.ts";
import { runDelegatedTool } from "../src/commands/delegate.ts";

function createRecorder(): {
  readonly io: CliIo;
  readonly out: () => string;
  readonly err: () => string;
} {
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

function createGitFixtureRepo(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-cli-qa-base-"));
  const git = (...args: string[]) => execFileSync("git", args, { cwd: root, stdio: "ignore" });
  git("-c", "init.defaultBranch=develop", "init", "-q");
  git("config", "user.email", "test@example.com");
  git("config", "user.name", "Test");
  fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "qa-fixture", private: true, type: "module" }));
  fs.mkdirSync(path.join(root, "spec"), { recursive: true });
  fs.writeFileSync(
    path.join(root, "spec", "index.md"),
    "# Fixture\n\n## Story: Manual check\n\nChecked manually.\n",
  );
  git("add", "-A");
  git("commit", "-q", "-m", "init");
  fs.writeFileSync(path.join(root, "README.md"), "dirty\n");
  return root;
}

describe("qa --base git flag safety, target directory resolution, and delegated stderr forwarding", () => {
  test("refuses leading-dash --base values and blocks git diff option injection across runCli, runQaCommand, and planQa", async () => {
    const root = createGitFixtureRepo();
    try {
      const injectedCliPath = path.join(root, "cli-injected");
      for (const argv of [
        ["qa", "plan", `--base=--output=${injectedCliPath}`, "--json"],
        ["qa", "run", "--base", " -R ", "--json"],
      ]) {
        const rec = createRecorder();
        const code = await runCli({ argv, commands, rootDir: root, cwd: root, io: rec.io });
        expect(code).toBe(2);
        expect(JSON.parse(rec.out()) as unknown).toEqual({
          ok: false,
          command: "qa",
          error: '--base must not start with "-".',
        });
      }
      expect(fs.existsSync(`${injectedCliPath}...HEAD`)).toBe(false);

      const injectedDirectPath = path.join(root, "direct-injected");
      let directOut = "";
      const directCode = await runQaCommand(
        ["plan", `--base=--output=${injectedDirectPath}`, "--json"],
        root,
        { stdout: (chunk) => { directOut += chunk; }, stderr: () => undefined },
      );
      expect(directCode).toBe(1);
      expect(JSON.parse(directOut) as unknown).toEqual({
        ok: false,
        error: '--base must not start with "-"',
      });
      expect(fs.existsSync(`${injectedDirectPath}...HEAD`)).toBe(false);

      const injectedPlanPath = path.join(root, "plan-injected");
      const directPlan = planQa(root, { changed: true, base: `--output=${injectedPlanPath}` });
      expect(fs.existsSync(`${injectedPlanPath}...HEAD`)).toBe(false);
      expect(directPlan.warnings.some((warning) => warning.includes("must not start with"))).toBe(true);

      const injectedEnvPath = path.join(root, "env-injected");
      const prevBaseRef = process.env.GITHUB_BASE_REF;
      try {
        process.env.GITHUB_BASE_REF = `--output=${injectedEnvPath}`;
        const envPlan = planQa(root, { changed: true });
        expect(fs.existsSync(`${injectedEnvPath}...HEAD`)).toBe(false);
        expect(envPlan.warnings.length).toBeGreaterThan(0);
      } finally {
        if (prevBaseRef === undefined) delete process.env.GITHUB_BASE_REF;
        else process.env.GITHUB_BASE_REF = prevBaseRef;
      }
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  test("refuses leading-dash value-flag values instead of swallowing the next flag", async () => {
        const root = createGitFixtureRepo();
        try {
                for (const [argv, error] of [
                          [
                                      ["qa", "plan", "--story", "--json"],
                                      '--story must not start with "-".',
                                    ],
                          [
                                      ["qa", "record", "--status", "--json"],
                                      '--status must not start with "-".',
                                    ],
                        ] as const) {
                          const rec = createRecorder();
                          expect(
                                      await runCli({
                                                    argv: [...argv],
                                                    commands,
                                                    rootDir: root,
                                                    cwd: root,
                                                    io: rec.io,
                                                  ),
                                    ).toBe(1);
                          expect(JSON.parse(rec.out()) as unknown).toEqual({
                                      ok: false,
                                      command: "qa",
                                      error,
                                    );
                }

                const rec = createRecorder();
                expect(
                          await runCli({
                                      argv: ["qa", "plan", "--story", "Manual check", "--json"],
                                      commands,
                                      rootDir: root,
                                      cwd: root,
                                      io: rec.io,
                                    ),
                        ).toBe(0);
                expect(
                          (JSON.parse(rec.out()) as { readonly ok: boolean }).ok,
                        ).toBe(true);
        } finally {
                fs.rmSync(root, { recursive: true, force: true });
        }
  });
  
                            test("refuses empty or extra positional arguments instead of falling back to rootDir and wiping .cache/qa", async () => {
    const root = createGitFixtureRepo();
    try {
      const cacheFile = path.join(root, ".cache", "qa", "receipts.json");
      fs.mkdirSync(path.dirname(cacheFile), { recursive: true });
      fs.writeFileSync(cacheFile, JSON.stringify({ version: 1, branches: {} }));

      for (const [argv, error] of [
        [["qa", "", "--json"], "Subcommand must not be empty."],
        [["qa", "   ", "--json"], "Subcommand must not be empty."],
        [["qa", "clean", "", "--json"], "Target directory must not be empty."],
        [["qa", "clean", "   ", "--json"], "Target directory must not be empty."],
        [["qa", "status", ".", "extra", "--json"], 'Unexpected positional argument "extra".'],
      ] as const) {
        const rec = createRecorder();
        const code = await runCli({ argv: [...argv], commands, rootDir: root, cwd: root, io: rec.io });
        expect(code).toBe(2);
        expect(JSON.parse(rec.out()) as unknown).toEqual({ ok: false, command: "qa", error });
      }
      expect(fs.existsSync(cacheFile)).toBe(true);

      let cleanOut = "";
      expect(await runQaCommand(["clean", "", "--json"], root, { stdout: (s) => { cleanOut += s; } })).toBe(1);
      expect(JSON.parse(cleanOut) as unknown).toEqual({ ok: false, error: "target directory must not be empty" });
      expect(fs.existsSync(cacheFile)).toBe(true);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  test("resolves explicit target directory positional relative to ctx.cwd while defaulting omitted target to ctx.rootDir", async () => {
    const root = createGitFixtureRepo();
    try {
      const subPkg = path.join(root, "packages", "sub");
      fs.mkdirSync(path.join(subPkg, "spec"), { recursive: true });
      fs.writeFileSync(path.join(subPkg, "package.json"), JSON.stringify({ name: "sub-pkg", private: true }));
      fs.writeFileSync(
        path.join(subPkg, "spec", "sub.md"),
        "# Sub\n\n## Story: Sub story one\n\nFirst.\n\n## Story: Sub story two\n\nSecond.\n",
      );

      const subRec = createRecorder();
      expect(await runCli({ argv: ["qa", "status", ".", "--summary", "--json"], commands, rootDir: root, cwd: subPkg, io: subRec.io })).toBe(0);
      const subPayload = JSON.parse(subRec.out()) as { readonly ok: boolean; readonly data: { readonly root: string; readonly summary: { readonly total: number } } };
      expect(subPayload.ok).toBe(true);
      expect(subPayload.data.root).toBe(fs.realpathSync(subPkg));
      expect(subPayload.data.summary.total).toBe(2);

      const defaultRec = createRecorder();
      expect(await runCli({ argv: ["qa", "status", "--summary", "--json"], commands, rootDir: root, cwd: subPkg, io: defaultRec.io })).toBe(0);
      const defaultPayload = JSON.parse(defaultRec.out()) as { readonly ok: boolean; readonly data: { readonly root: string; readonly summary: { readonly total: number } } };
      expect(defaultPayload.ok).toBe(true);
      expect(defaultPayload.data.root).toBe(fs.realpathSync(root));
      expect(defaultPayload.data.summary.total).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  test("preserves trailing spaces in a valid target directory across runCli and runQaCommand", async () => {
    const root = createGitFixtureRepo();
    try {
      const subPkg = path.join(root, "packages", "sub ");
      fs.mkdirSync(path.join(subPkg, "spec"), { recursive: true });
      fs.writeFileSync(path.join(subPkg, "package.json"), JSON.stringify({ name: "sub-pkg", private: true }));
      fs.writeFileSync(
        path.join(subPkg, "spec", "sub.md"),
        "# Sub\n\n## Story: Sub story one\n\nFirst.\n\n## Story: Sub story two\n\nSecond.\n",
      );

      const subRec = createRecorder();
      expect(await runCli({ argv: ["qa", "status", "packages/sub ", "--summary", "--json"], commands, rootDir: root, cwd: root, io: subRec.io })).toBe(0);
      const subPayload = JSON.parse(subRec.out()) as { readonly ok: boolean; readonly data: { readonly root: string; readonly summary: { readonly total: number } } };
      expect(subPayload.ok).toBe(true);
      expect(subPayload.data.root).toBe(fs.realpathSync(subPkg));
      expect(subPayload.data.summary.total).toBe(2);

      let directOut = "";
      expect(
        await runQaCommand(["status", "packages/sub ", "--summary", "--json"], root, {
          stdout: (chunk) => {
            directOut += chunk;
          },
          stderr: () => undefined,
        }),
      ).toBe(0);
      const directPayload = JSON.parse(directOut) as { readonly ok: boolean; readonly root: string; readonly summary: { readonly total: number } };
      expect(directPayload.ok).toBe(true);
      expect(directPayload.root).toBe(fs.realpathSync(subPkg));
      expect(directPayload.summary.total).toBe(2);

      const siblingPkg = path.join(root, "packages", "sub");
      fs.mkdirSync(path.join(siblingPkg, "spec"), { recursive: true });
      fs.writeFileSync(path.join(siblingPkg, "package.json"), JSON.stringify({ name: "sub-sibling", private: true }));
      fs.writeFileSync(
        path.join(siblingPkg, "spec", "sibling.md"),
        "# Sibling\n\n## Story: Sibling story\n\nOnly one.\n",
      );

      const disambigRec = createRecorder();
      expect(await runCli({ argv: ["qa", "status", "packages/sub ", "--summary", "--json"], commands, rootDir: root, cwd: root, io: disambigRec.io })).toBe(0);
      const disambigPayload = JSON.parse(disambigRec.out()) as { readonly ok: boolean; readonly data: { readonly root: string; readonly summary: { readonly total: number } } };
      expect(disambigPayload.ok).toBe(true);
      expect(disambigPayload.data.root).toBe(fs.realpathSync(subPkg));
      expect(disambigPayload.data.summary.total).toBe(2);

      let disambigDirectOut = "";
      expect(
        await runQaCommand(["status", "packages/sub ", "--summary", "--json"], root, {
          stdout: (chunk) => {
            disambigDirectOut += chunk;
          },
          stderr: () => undefined,
        }),
      ).toBe(0);
      const disambigDirectPayload = JSON.parse(disambigDirectOut) as { readonly ok: boolean; readonly root: string; readonly summary: { readonly total: number } };
      expect(disambigDirectPayload.ok).toBe(true);
      expect(disambigDirectPayload.root).toBe(fs.realpathSync(subPkg));
      expect(disambigDirectPayload.summary.total).toBe(2);

      const defaultRec = createRecorder();
      expect(await runCli({ argv: ["qa", "status", "--summary", "--json"], commands, rootDir: root, cwd: subPkg, io: defaultRec.io })).toBe(0);
      const defaultPayload = JSON.parse(defaultRec.out()) as { readonly ok: boolean; readonly data: { readonly root: string; readonly summary: { readonly total: number } } };
      expect(defaultPayload.ok).toBe(true);
      expect(defaultPayload.data.root).toBe(fs.realpathSync(root));
      expect(defaultPayload.data.summary.total).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  test("forwards non-fatal stderr warnings on exit 0 and emits no blank stdout line when delegated output is empty", async () => {
    const root = createGitFixtureRepo();
    try {
      const warnRec = createRecorder();
      const code = await runCli({
        argv: ["qa", "run", "--base", "refs/heads/nonexistent-base-branch"],
        commands,
        rootDir: root,
        cwd: root,
        io: warnRec.io,
      });
      expect(code).toBe(0);
      expect(warnRec.out()).toContain("qa run: skipped test execution");
      expect(warnRec.err()).toContain('warning: git diff against base ref "refs/heads/nonexistent-base-branch" failed');

      const silentRec = createRecorder();
      const silentRes = await runDelegatedTool(
        "qa",
        ["noop"],
        ["noop"],
        { rootDir: root, cwd: root, json: false, io: silentRec.io },
        (_argv, _rootDir, io) => {
          io.stderr("warning: minor diagnostic");
          return Promise.resolve(0);
        },
      );
      expect(silentRes).toEqual({
        ok: true,
        data: { exitCode: 0, output: "" },
      });
      expect("lines" in silentRes).toBe(false);
      expect(silentRec.out()).toBe("");
      expect(silentRec.err()).toBe("warning: minor diagnostic\n");
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
