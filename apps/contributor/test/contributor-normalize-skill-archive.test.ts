// spec/contributor/installation.md, "Installation tracks verification, activation, and readback separately"
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-normalize-archive-"));
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

const script = path.join(import.meta.dirname, "support", "installer", "normalize-skill-archive.py");

function python(): string {
  for (const candidate of ["python3", "python"]) {
    if (spawnSync(candidate, ["--version"], { encoding: "utf8" }).status === 0) return candidate;
  }
  throw new Error("normalize-skill-archive tests require Python 3");
}

const writer = [
  "import sys, zipfile",
  "archive, names = sys.argv[1], sys.argv[2:]",
  "with zipfile.ZipFile(archive, 'w') as z:",
  "    for name in names:",
  "        entry = zipfile.ZipInfo(name, (1980, 1, 1, 0, 0, 0))",
  "        entry.create_system = 3",
  "        entry.external_attr = 0o100644 << 16",
  "        z.writestr(entry, b'x')",
].join("\n");

function normalize(label: string, names: string[]) {
  const archive = path.join(root, `${label}.skill`);
  const made = spawnSync(python(), ["-c", writer, archive, ...names], { encoding: "utf8" });
  expect(made.status, made.stderr).toBe(0);
  return { archive, run: spawnSync(python(), [script, archive], { encoding: "utf8" }) };
}

describe("normalize-skill-archive", () => {
  it("refuses entry paths that collide once normalized, and keeps clean paths", () => {
    for (const [label, names] of [
      ["double-slash", ["a/b.txt", "a//b.txt"]],
      ["dot-segment", ["a/b.txt", "a/./b.txt"]],
      ["leading-dot", ["a/b.txt", "./a/b.txt"]],
    ] as const) {
      const { run } = normalize(label, [...names]);
      expect(run.status, run.stderr).not.toBe(0);
      expect(run.stderr).toContain("unsafe path");
    }
    const clean = normalize("clean", ["a/c.txt", "a/b.txt"]);
    expect(clean.run.status, clean.run.stderr).toBe(0);
    const listed = spawnSync(python(), ["-c", "import sys, zipfile; print('\\n'.join(zipfile.ZipFile(sys.argv[1]).namelist()))", clean.archive], { encoding: "utf8" });
    expect(listed.stdout.trim().split("\n")).toEqual(["a/b.txt", "a/c.txt"]);
  });
});
