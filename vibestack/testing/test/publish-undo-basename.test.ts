import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { publishGen } from "../../units.ts";

describe("publishGen rollback", () => {
  it("restores same-basename files in different directories", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-publish-"));
    const a = path.join(root, "gen", "a", "x.ts");
    const b = path.join(root, "gen", "b", "x.ts");
    const blocker = path.join(root, "gen", "blocker");
    fs.mkdirSync(path.dirname(a), { recursive: true });
    fs.mkdirSync(path.dirname(b), { recursive: true });
    fs.mkdirSync(blocker);
    fs.writeFileSync(a, "old-a");
    fs.writeFileSync(b, "old-b");
    const staged = new Map([[a, "new-a"], [b, "new-b"], [blocker, "x"]]);
    expect(() => publishGen(root, staged)).toThrow();
    expect(fs.readFileSync(a, "utf8")).toBe("old-a");
    expect(fs.readFileSync(b, "utf8")).toBe("old-b");
  });
});
