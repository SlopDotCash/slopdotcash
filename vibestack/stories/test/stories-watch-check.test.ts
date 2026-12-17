import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { expect, test } from "vitest";

test("gen --watch --check is refused instead of ignoring --check", () => {
  const dir = mkdtempSync(join(tmpdir(), "vibestack-stories-cli-"));
  const cli = resolve(import.meta.dirname, "../cli.ts");
  const res = spawnSync(process.execPath, [cli, "gen", "--watch", "--check"], { cwd: dir, encoding: "utf8", timeout: 30_000 });
  expect(res.status).toBe(2);
  expect(res.stderr).toMatch(/--watch and --check/);
  expect(res.stderr).toMatch(/usage: stories gen/);
  expect(existsSync(join(dir, "generated"))).toBe(false);
});
