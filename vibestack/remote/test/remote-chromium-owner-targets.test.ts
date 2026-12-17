import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { defaultProvision } from "../client.ts";

const roots: string[] = [];

function project(owner: Record<string, unknown>): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "vsr-chromium-"));
  roots.push(root);
  fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ devDependencies: { playwright: "1.0.0" } }));
  fs.writeFileSync(path.join(root, "vibestack.json"), JSON.stringify({
    defaults: { lang: "rust" },
    spec: { owners: { api: owner } },
  }));
  return root;
}

afterAll(() => {
  for (const root of roots) fs.rmSync(root, { recursive: true, force: true });
});

describe("defaultProvision Chromium", () => {
  it("provisions Chromium for a web language named only in owner targets", () => {
    expect(defaultProvision(project({ dir: "crates/api", lang: "rust", targets: ["rust", "ts"] })))
      .toEqual(["pnpm exec playwright install --with-deps chromium"]);
  });

  it("does not provision Chromium for non-web targets or skipped explore", () => {
    expect(defaultProvision(project({ dir: "crates/api", lang: "rust", targets: ["rust"] }))).toEqual([]);
    expect(defaultProvision(project({
      dir: "crates/api",
      lang: "rust",
      targets: ["rust", "ts"],
      stages: { explore: "skip" },
    }))).toEqual([]);
    expect(defaultProvision(project({ dir: "apps/web", lang: "ts" })))
      .toEqual(["pnpm exec playwright install --with-deps chromium"]);
  });
});
