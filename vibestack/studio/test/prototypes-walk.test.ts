import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { listPrototypes, prototypeStamps } from "../src/prototypes.ts";

const tmpDirs: string[] = [];

afterEach(() => {
  for (const dir of tmpDirs.splice(0)) {
    const sub = path.join(dir, "prototype", "sub");
    if (fs.existsSync(sub)) fs.chmodSync(sub, 0o755);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('prototype scan (spec/index.md, "Story: Preview the app")', () => {
  it("an unreadable prototype subdirectory is skipped, not a throw", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "studio-proto-walk-"));
    tmpDirs.push(root);
    fs.mkdirSync(path.join(root, "prototype", "sub"), { recursive: true });
    fs.writeFileSync(path.join(root, "prototype", "index.html"), "<title>Home</title>");
    fs.writeFileSync(path.join(root, "prototype", "sub", "a.html"), "<title>A</title>");
    fs.chmodSync(path.join(root, "prototype", "sub"), 0o000);

    const snapshot = listPrototypes(root, 1);
    expect(snapshot.exists).toBe(true);
    expect(snapshot.files.map((file) => file.file)).toContain("index.html");
    expect(prototypeStamps(root).combined).not.toBe("invalid");
  });
});
