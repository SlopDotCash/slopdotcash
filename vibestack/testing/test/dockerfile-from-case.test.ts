import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { runPackage } from "../../package.ts";

const packageDockerfile = async (text: string) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "vs-pkg-docker-"));
  fs.writeFileSync(path.join(root, "Dockerfile"), text);
  return runPackage(root);
};

describe("runPackage Dockerfile verification", () => {
  it("accepts a lowercase from instruction, as Docker does", async () => {
    expect((await packageDockerfile("from node:22\n")).ok).toBe(true);
    expect((await packageDockerfile("From --platform=linux/amd64 node:22 AS build\n")).ok).toBe(true);
  });

  it("still refuses a Dockerfile with no base image", async () => {
    expect((await packageDockerfile("CMD [\"true\"]\n")).ok).toBe(false);
    expect((await packageDockerfile("FROM --platform=linux/amd64\n")).ok).toBe(false);
  });
});
