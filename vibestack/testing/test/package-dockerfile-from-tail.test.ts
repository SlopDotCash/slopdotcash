import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { runPackage } from "../../package.ts";

const dirs: string[] = [];
async function verdict(dockerfile: string): Promise<boolean> {
  const root = mkdtempSync(join(tmpdir(), "package-dockerfile-"));
  dirs.push(root);
  writeFileSync(join(root, "Dockerfile"), dockerfile);
  const report = await runPackage(root, { target: "docker" });
  return report.ok;
}
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });

describe("Dockerfile FROM tail", () => {
  it("accepts a plain image and a named stage", async () => {
    await expect(verdict("FROM node:26-slim\n")).resolves.toBe(true);
    await expect(verdict("FROM node:26-slim AS build\n")).resolves.toBe(true);
    await expect(verdict("FROM --platform=linux/amd64 node:26-slim as build-1\n")).resolves.toBe(true);
  });
  it("refuses junk after the image or stage name", async () => {
    await expect(verdict("FROM node:26-slim junk\n")).resolves.toBe(false);
    await expect(verdict("FROM node:26-slim AS\n")).resolves.toBe(false);
    await expect(verdict("FROM node:26-slim AS build extra\n")).resolves.toBe(false);
  });
});
