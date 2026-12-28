import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { packageManager } from "../../util.ts";

const roots: string[] = [];

function project(manifest: unknown, lock?: string): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-package-manager-"));
  roots.push(root);
  fs.writeFileSync(path.join(root, "package.json"), JSON.stringify(manifest));
  if (lock) fs.writeFileSync(path.join(root, lock), "");
  return root;
}

afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

describe("packageManager", () => {
  it("ignores a non-string packageManager instead of throwing, and falls back to the lock file", () => {
    const root = project({ packageManager: 123 }, "pnpm-lock.yaml");
    expect(packageManager(root)).toEqual({ name: "pnpm", lock: path.join(root, "pnpm-lock.yaml") });
  });

  it("ignores an empty packageManager instead of reporting an empty name", () => {
    const root = project({ packageManager: "" }, "yarn.lock");
    expect(packageManager(root)).toEqual({ name: "yarn", lock: path.join(root, "yarn.lock") });
  });

  it("still prefers a declared package manager over the lock file", () => {
    const root = project({ packageManager: "bun@1.2.0" }, "package-lock.json");
    expect(packageManager(root)).toEqual({ name: "bun", lock: path.join(root, "package-lock.json") });
  });
});
