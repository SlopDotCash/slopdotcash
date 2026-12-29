import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { planPackage, runPackage } from "../../package.ts";

const tempDirs: string[] = [];

afterAll(() => {
  for (const dir of tempDirs) fs.rmSync(dir, { recursive: true, force: true });
});

async function dockerfileVerdict(text: string): Promise<boolean> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vs-pkg-dockerfile-"));
  tempDirs.push(dir);
  fs.writeFileSync(path.join(dir, "Dockerfile"), text, "utf8");
  const report = await runPackage(dir, { target: "docker" });
  expect(report.steps.map((step) => step.step.target)).toEqual(["docker"]);
  return report.ok;
}

describe("vibestack package Dockerfile verification", () => {
  it("accepts a Dockerfile that begins with FROM in any case, after directives, comments and global ARGs", async () => {
    const accepted = [
      "FROM node:26-slim\n",
      "from node:26-slim\n",
      "From node:26-slim\n",
      "# syntax=docker/dockerfile:1\narg TAG=26\nfrom --platform=$BUILDPLATFORM node:${TAG} as build\n",
      "FROM \\\n  node:26-slim\n",
      "# escape=`\nFROM `\n  node:26-slim\n",
      "\uFEFFfrom scratch\n",
    ];
    for (const text of accepted) expect(await dockerfileVerdict(text), text).toBe(true);
  });

  it("refuses a Dockerfile whose FROM is only named, or that does not begin with one", async () => {
    const refused = [
      "# FROM node:26-slim\n",
      "RUN echo hi\nFROM node:26-slim\n",
      "RUN <<EOF\nFROM node:26-slim\nEOF\n",
      "FROM --platform=linux/amd64\n",
      "FROM --platform\n",
      "FROM --platform=\n",
      "FROM --platform= node:26-slim\n",
      "FROM --unknown=1 node:26-slim\n",
      "FROM\n",
      "ARG\nFROM node:26-slim\n",
      "",
    ];
    for (const text of refused) expect(await dockerfileVerdict(text), text).toBe(false);
  });
});

describe("vibestack package expected artifacts", () => {
  it("fails when only some expected artifact patterns are produced", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vs-pkg-artifacts-"));
    tempDirs.push(dir);
    fs.writeFileSync(path.join(dir, "pyproject.toml"), "[project]\nname = \"demo\"\n", "utf8");
    const report = await runPackage(dir, {
      hasBin: () => true,
      runCommand: () => {
        fs.mkdirSync(path.join(dir, "dist"), { recursive: true });
        fs.writeFileSync(path.join(dir, "dist", "demo-1.whl"), "", "utf8");
        return Promise.resolve({ ok: true, exitCode: 0, output: "built" });
      },
    });
    expect(report.ok).toBe(false);
    expect(report.steps[0]?.output).toContain("dist/*.tar.gz");
  });
});
