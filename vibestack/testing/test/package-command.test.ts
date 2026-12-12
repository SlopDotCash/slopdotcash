import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { runPackageCommand } from "../../package.ts";
import { main } from "../../pipeline.ts";

const roots: string[] = [];

function makeRoot(names: readonly string[]): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-package-"));
  roots.push(root);
  for (const name of names) fs.mkdirSync(path.join(root, name));
  return root;
}

afterEach(() => {
  vi.restoreAllMocks();
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

describe("runPackageCommand", () => {
  it("treats everything after -- as the directory, even when it spells a flag", async () => {
    const root = makeRoot(["--json", "-"]);
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);

    await expect(runPackageCommand(["--", "--json"], root)).resolves.toBe(0);
    await expect(runPackageCommand(["--", "-"], root)).resolves.toBe(0);
    expect(log.mock.calls.flat()).toEqual([
      "no packaging steps detected for this project",
      "no packaging steps detected for this project",
    ]);
    expect(error).not.toHaveBeenCalled();
  });

  it("does not read flags or help after --", async () => {
    const root = makeRoot([]);
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);

    await expect(runPackageCommand(["--", "--owner", "x"], root)).resolves.toBe(2);
    await expect(runPackageCommand(["--", "--help"], root)).resolves.toBe(2);
    expect(log).not.toHaveBeenCalled();
    expect(error.mock.calls.flat()).toEqual([
      "package: unexpected argument x",
      `package: not an existing directory: ${path.join(root, "--help")}`,
    ]);
  });

  it("still reads flags and help before --", async () => {
    const root = makeRoot(["plain"]);
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    await expect(runPackageCommand(["--help"], root)).resolves.toBe(0);
    await expect(runPackageCommand(["--dry-run", "--json", "plain"], root)).resolves.toBe(0);
    expect(log.mock.calls[0]?.[0]).toContain("usage: vibestack package");
    expect(JSON.parse(String(log.mock.calls[1]?.[0]))).toMatchObject({
      root: path.join(root, "plain"),
      dryRun: true,
      steps: [],
    });
  });
});

describe("spec package", () => {
  it("treats everything after -- as the directory, as runPackageCommand does", async () => {
    const root = makeRoot(["--json"]);
    vi.spyOn(process, "cwd").mockReturnValue(root);
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const exitCode = process.exitCode;

    try {
      await main(["package", "--", "--json"]);
      expect(process.exitCode).toBe(0);
    } finally {
      process.exitCode = exitCode;
    }
    expect(log.mock.calls.flat()).toEqual(["no packaging steps detected for this project"]);
    expect(error).not.toHaveBeenCalled();
  });
});
