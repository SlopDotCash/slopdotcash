import { spawn, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, realpathSync, renameSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { expect, onTestFinished, test } from "vitest";

const here = (file: string) => resolve(import.meta.dirname, file);
const cliPath = here("../cli.ts");
const specPath = here("../../spec.ts");
const fixturesDir = here("fixtures");

function makeFixtureProject(options?: { removeTable?: boolean }) {
  const dir = mkdtempSync(join(realpathSync(tmpdir()), "vibestack-stories-cli-"));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  cpSync(fixturesDir, dir, { recursive: true });
  renameSync(join(dir, "modules"), join(dir, "node_modules"));
  if (options?.removeTable) {
    rmSync(join(dir, "src", "Table.tsx"));
  }
  return dir;
}

function runCli(args: string[], cwd: string) {
  return spawnSync(process.execPath, [cliPath, ...args], {
    cwd,
    encoding: "utf8",
    timeout: 30_000,
  });
}

test("rejects missing or unknown subcommands, unknown options, and invalid flag syntax without writing stories", () => {
  const dir = makeFixtureProject();

  for (const args of [
    [],
    ["unknown"],
    ["--check"],
    ["--watch"],
    ["gen", "--chek"],
    ["gen", "--watc"],
    ["gen", "--unknown"],
    ["gen", "--help"],
    ["gen", "--check=false"],
    ["gen", "--check=true"],
    ["gen", "--watch=false"],
    ["gen", "-h"],
    ["gen", "-c"],
    ["gen", "-w"],
    ["gen", "--check", "--unknown"],
  ]) {
    const res = runCli(args, dir);
    expect(res.status, args.join(" ")).toBe(2);
    expect(res.stdout, args.join(" ")).toBe("");
    expect(res.stderr, args.join(" ")).toMatch(/usage: stories gen/);
  }

  expect(existsSync(join(dir, "generated"))).toBe(false);
});

test("rejects unexpected positionals and post-separator arguments without side effects", () => {
  const dir = makeFixtureProject();

  for (const args of [
    ["gen", "extra"],
    ["gen", "--check", "extra"],
    ["gen", "extra", "--check"],
    ["gen", "--watch", "extra"],
    ["gen", ""],
    ["gen", "   "],
    ["gen", "-"],
    ["gen", "--", "extra"],
    ["gen", "--", "--check"],
    ["gen", "--", "--watch"],
  ]) {
    const res = runCli(args, dir);
    expect(res.status, args.join(" ")).toBe(2);
    expect(res.stdout, args.join(" ")).toBe("");
    expect(res.stderr, args.join(" ")).toMatch(/usage: stories gen/);
  }

  const specRes = spawnSync(process.execPath, [specPath, "stories", "gen", "--chek"], {
    cwd: dir,
    encoding: "utf8",
    timeout: 30_000,
  });
  expect(specRes.status).toBe(2);
  expect(specRes.stdout).toBe("");
  expect(specRes.stderr).toMatch(/usage: stories gen/);

  expect(existsSync(join(dir, "generated"))).toBe(false);
});

test("preserves valid gen, gen --check, duplicate flags, -- end-of-options, and spec stories dispatch", () => {
  const diagDir = makeFixtureProject();

  const genRes = runCli(["gen"], diagDir);
  expect(genRes.status).toBe(0);
  expect(existsSync(join(diagDir, "generated", "stories", "catalog.json"))).toBe(true);
  expect(genRes.stderr).toContain("Table:");

  const checkFailRes = runCli(["gen", "--check"], diagDir);
  expect(checkFailRes.status).toBe(1);
  expect(checkFailRes.stderr).toContain("Table:");

  const dupCheckFailRes = runCli(["gen", "--check", "--check"], diagDir);
  expect(dupCheckFailRes.status).toBe(1);

  const endOfOptsRes = runCli(["gen", "--check", "--"], diagDir);
  expect(endOfOptsRes.status).toBe(1);

  const bareEndOfOptsRes = runCli(["gen", "--"], diagDir);
  expect(bareEndOfOptsRes.status).toBe(0);

  const cleanDir = makeFixtureProject({ removeTable: true });
  const cleanCheckRes = runCli(["gen", "--check"], cleanDir);
  expect(cleanCheckRes.status).toBe(0);
  expect(cleanCheckRes.stderr).toBe("");
  expect(existsSync(join(cleanDir, "generated", "stories", "catalog.json"))).toBe(true);

  const specCleanRes = spawnSync(process.execPath, [specPath, "stories", "gen", "--check"], {
    cwd: cleanDir,
    encoding: "utf8",
    timeout: 30_000,
  });
  expect(specCleanRes.status).toBe(0);
  expect(specCleanRes.stderr).toBe("");
});

test("preserves valid gen --watch and gen --watch --check startup and generation", async () => {
  for (const args of [
    ["gen", "--watch"],
    ["gen", "--watch", "--check"],
  ]) {
    const cleanDir = makeFixtureProject({ removeTable: true });
    const child = spawn(process.execPath, [cliPath, ...args], {
      cwd: cleanDir,
      stdio: ["ignore", "pipe", "pipe"],
    });
    onTestFinished(() => {
      if (child.exitCode === null) child.kill("SIGTERM");
    });

    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk: string) => {
      stderr += chunk;
    });

    const catalog = join(cleanDir, "generated", "stories", "catalog.json");
    const deadline = Date.now() + 15_000;
    while (Date.now() < deadline && !(existsSync(catalog) && stdout.includes("components")) && child.exitCode === null) {
      await new Promise((done) => setTimeout(done, 50));
    }

    expect(child.exitCode, `${args.join(" ")}: ${stderr}`).toBeNull();
    expect(existsSync(catalog), args.join(" ")).toBe(true);
    expect(stderr, args.join(" ")).toBe("");
    expect(stdout, args.join(" ")).toContain("components");

    child.kill("SIGTERM");
    await new Promise<void>((done) => {
      child.once("exit", () => done());
    });
  }
});
