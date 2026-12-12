// spec/operations/release.md, "Story: Publish under the shared environment lock only while the tested source may still be deployed"
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { loadPagesRoutes } from "./catalog.ts";

function routesRoot(routes: unknown): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pages-routes-"));
  const publicDir = path.join(root, "apps", "app", "public");
  fs.mkdirSync(publicDir, { recursive: true });
  fs.writeFileSync(path.join(publicDir, "_routes.json"), JSON.stringify(routes), "utf8");
  return root;
}

describe("loadPagesRoutes", () => {
  it("refuses excluded, malformed, and unsupported-version routes instead of silently dropping them", () => {
    const roots = [
      routesRoot({ version: 1, include: ["/api/*"], exclude: ["/api/public/*"] }),
      routesRoot({ version: 1, include: ["/api/*", 42, ""] }),
      routesRoot({ version: 2, include: ["/api/*"] }),
    ];
    try {
      for (const root of roots) expect(() => loadPagesRoutes(root)).toThrow(/_routes\.json/u);
      const valid = routesRoot({ version: 1, include: ["/api/*"], exclude: [] });
      roots.push(valid);
      expect(loadPagesRoutes(valid)).toEqual(["/api/*"]);
    } finally {
      for (const root of roots) fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
