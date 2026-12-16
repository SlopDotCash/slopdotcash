import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { resolveViteServeCommand } from "../../explore.ts";

const tempDirs: string[] = [];
function app(script: string): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "vs-explore-vite-"));
  tempDirs.push(root);
  fs.mkdirSync(path.join(root, "node_modules", ".bin"), { recursive: true });
  fs.writeFileSync(path.join(root, "node_modules", ".bin", "vite"), "#!/bin/sh\n");
  fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ scripts: { dev: script } }));
  return root;
}
afterAll(() => {
  for (const dir of tempDirs) fs.rmSync(dir, { recursive: true, force: true });
});

describe("explore vite serve command", () => {
  it("does not treat a vite build or preview script as a serve command", () => {
    expect(resolveViteServeCommand(app("vite build"), "dev")).toBeUndefined();
    expect(resolveViteServeCommand(app("vite preview --port 4173"), "dev")).toBeUndefined();
  });

  it("still resolves plain and flag-only vite scripts", () => {
    expect(resolveViteServeCommand(app("vite"), "dev")).toContain("vite");
    expect(resolveViteServeCommand(app("vite --port 5173"), "dev")).toContain("--port 5173");
    expect(resolveViteServeCommand(app("vite dev --port 5173"), "dev")).toContain("dev --port 5173");
  });
});
