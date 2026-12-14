import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

describe("adoptImage worktree removal", () => {
  it("does not drop a worktree that holds the kept worktree under a ..foo directory", async () => {
    const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "vs-adopt-dotdot-")));
    const home = path.join(root, "home");
    const work = path.join(home, "work");
    const kept = path.join(work, "..foo", "keep");
    const state = path.join(home, ".vibestack", "state");
    fs.mkdirSync(kept, { recursive: true });
    fs.writeFileSync(path.join(kept, "file.txt"), "keep", "utf8");
    fs.mkdirSync(path.join(state, "keep"), { recursive: true });
    fs.mkdirSync(path.join(state, "other"), { recursive: true });
    fs.writeFileSync(path.join(home, ".vibestack", "box"), "old-box", "utf8");
    fs.writeFileSync(path.join(state, "keep", "owned"), kept, "utf8");
    fs.writeFileSync(path.join(state, "other", "owned"), work, "utf8");
    const previousHome = process.env.HOME;
    process.env.HOME = home;
    vi.resetModules();
    try {
      const { adoptImage } = await import("../adopt.ts");
      const adopted = await adoptImage("new-box", "keep");
      expect(adopted.removed).toEqual([]);
      expect(fs.readFileSync(path.join(kept, "file.txt"), "utf8")).toBe("keep");
    } finally {
      if (previousHome === undefined) delete process.env.HOME;
      else process.env.HOME = previousHome;
      vi.resetModules();
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
