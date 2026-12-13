import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { turboCache } from "../depot.ts";

describe("turboCache turbo.jsonc", () => {
  it("finds the shared cache named by a turbo.jsonc with comments and trailing commas, not only turbo.json", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "vsr-depot-jsonc-"));
    try {
      const home = path.join(root, "home");
      const worktree = path.join(root, "worktree");
      fs.mkdirSync(path.join(home, ".config", "vibestack"), { recursive: true });
      fs.mkdirSync(worktree, { recursive: true });
      fs.writeFileSync(path.join(home, ".config", "vibestack", "turbo-cache.json"),
        JSON.stringify({ apiUrl: "https://cache.example", boxToken: "box" }));
      expect(turboCache(worktree, home)).toBeNull();
      fs.writeFileSync(path.join(worktree, "turbo.jsonc"),
        '{\n  // the shared cache\n  "remoteCache": { "apiUrl": "https://cache.example", },\n}\n');
      expect(turboCache(worktree, home)?.apiUrl).toBe("https://cache.example");
      fs.writeFileSync(path.join(worktree, "turbo.jsonc"),
        '{ "remoteCache": { "apiUrl": "https://other.example" } }');
      expect(turboCache(worktree, home)).toBeNull();
      fs.writeFileSync(path.join(worktree, "turbo.json"),
        JSON.stringify({ remoteCache: { apiUrl: "https://cache.example" } }));
      expect(turboCache(worktree, home)?.apiUrl).toBe("https://cache.example");
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
