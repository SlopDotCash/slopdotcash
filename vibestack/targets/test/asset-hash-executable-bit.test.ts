import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { hashAssetDirectory } from "../../alchemy.ts";

const tempDirs: string[] = [];
afterAll(() => {
  for (const dir of tempDirs) fs.rmSync(dir, { recursive: true, force: true });
});

describe("asset directory hash", () => {
  it("changes when a file becomes executable, and only then", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "vs-asset-hash-"));
    tempDirs.push(root);
    const script = path.join(root, "run.sh");
    fs.writeFileSync(script, "#!/bin/sh\necho hi\n");
    fs.chmodSync(script, 0o644);
    const plain = hashAssetDirectory(root).hash;
    expect(hashAssetDirectory(root).hash).toBe(plain);
    fs.chmodSync(script, 0o755);
    expect(hashAssetDirectory(root).hash).not.toBe(plain);
    fs.chmodSync(script, 0o644);
    expect(hashAssetDirectory(root).hash).toBe(plain);
  });
});
