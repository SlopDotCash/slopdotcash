import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseRegistry } from "../../worktrees.ts";

describe("parseRegistry createdAt", () => {
  it("rejects an entry whose createdAt is not a date", () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-worktree-registry-"));
    try {
      const file = path.join(scratch, "registry.json");
      fs.writeFileSync(file, JSON.stringify({
        version: 1,
        worktrees: { "/tmp/wt": { createdAt: "not-a-date", createdBy: { agent: "unknown" } } },
      }));
      expect(() => parseRegistry(file)).toThrow(/createdAt that is not a date/);

      fs.writeFileSync(file, JSON.stringify({
        version: 1,
        worktrees: { "/tmp/wt": { createdAt: "2026-12-17T00:00:00.000Z", createdBy: { agent: "unknown" } } },
      }));
      expect(parseRegistry(file).worktrees["/tmp/wt"]?.createdAt).toBe("2026-12-17T00:00:00.000Z");
      expect(parseRegistry(path.join(scratch, "absent.json"))).toEqual({ version: 1, worktrees: {} });
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
