import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { runPackage } from "../../package.ts";

describe("runPackage expected artifacts", () => {
  it("fails a step when one of its expected artifact patterns matches nothing", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "vs-pkg-artifacts-"));
    fs.writeFileSync(path.join(root, "pyproject.toml"), "[project]\nname = \"x\"\n");
    fs.mkdirSync(path.join(root, "dist"));
    fs.writeFileSync(path.join(root, "dist", "x.whl"), "");
    const report = await runPackage(root, {
      runCommand: async () => ({ ok: true, exitCode: 0, output: "built" }),
    });
    expect(report.ok).toBe(false);
    expect(report.steps[0]?.artifacts).toEqual(["dist/x.whl"]);
    expect(report.steps[0]?.output).toContain("dist/*.tar.gz");
  });

  it("passes when every expected artifact pattern matches", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "vs-pkg-artifacts-"));
    fs.writeFileSync(path.join(root, "pyproject.toml"), "[project]\nname = \"x\"\n");
    fs.mkdirSync(path.join(root, "dist"));
    fs.writeFileSync(path.join(root, "dist", "x.whl"), "");
    fs.writeFileSync(path.join(root, "dist", "x.tar.gz"), "");
    const report = await runPackage(root, {
      runCommand: async () => ({ ok: true, exitCode: 0, output: "built" }),
    });
    expect(report.ok).toBe(true);
  });
});
