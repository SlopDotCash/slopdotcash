import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { loadPagesRoutes } from "./catalog.ts";

describe("loadPagesRoutes", () => {
  it("lists a repeated include route once, in its first position", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop2-pages-routes-"));
    try {
      const publicDir = path.join(root, "apps", "app", "public");
      fs.mkdirSync(publicDir, { recursive: true });
      fs.writeFileSync(path.join(publicDir, "_routes.json"), '{ "include": ["/api/*", "/blog/*", "/api/*"] }', "utf8");
      expect(loadPagesRoutes(root)).toEqual(["/api/*", "/blog/*"]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
