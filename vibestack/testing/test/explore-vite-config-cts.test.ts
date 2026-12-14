import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { isFreshDist } from "../../explore.ts";

const tempDirs: string[] = [];
afterEach(() => {
  while (tempDirs.length > 0) fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
});

function freshRoot(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-explore-vite-config-"));
  tempDirs.push(root);
  fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ workspaces: [] }));
  fs.mkdirSync(path.join(root, "dist"));
  fs.mkdirSync(path.join(root, "src"));
  fs.writeFileSync(path.join(root, "dist", "index.html"), "<html></html>\n");
  fs.writeFileSync(path.join(root, "src", "index.ts"), "export {};\n");
  const built = new Date(Date.now() - 60_000);
  const older = new Date(Date.now() - 120_000);
  fs.utimesSync(path.join(root, "dist", "index.html"), built, built);
  fs.utimesSync(path.join(root, "src", "index.ts"), older, older);
  fs.utimesSync(path.join(root, "src"), older, older);
  fs.utimesSync(path.join(root, "package.json"), older, older);
  return root;
}

describe("isFreshDist Vite config names", () => {
  it("sees dev hooks in a vite.config.cts", () => {
    const root = freshRoot();
    expect(isFreshDist(root)).toBe(true);
    const config = path.join(root, "vite.config.cts");
    fs.writeFileSync(config, "export default { server: { proxy: {} } };\n");
    const older = new Date(Date.now() - 120_000);
    fs.utimesSync(config, older, older);
    expect(isFreshDist(root)).toBe(false);
  });

  it("sees a vite.config.cjs newer than the dist", () => {
    const root = freshRoot();
    const config = path.join(root, "vite.config.cjs");
    fs.writeFileSync(config, "module.exports = {};\n");
    const newer = new Date(Date.now() - 30_000);
    fs.utimesSync(config, newer, newer);
    expect(isFreshDist(root)).toBe(false);
  });
});
