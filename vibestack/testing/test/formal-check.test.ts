import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";

const tempDirs: string[] = [];

afterAll(() => {
  for (const dir of tempDirs) fs.rmSync(dir, { recursive: true, force: true });
});

describe("formal/check reference resolution", () => {
  it("accepts the reference shapes the spec parser accepts", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "vs-formal-check-"));
    tempDirs.push(root);
    const write = (rel: string, text: string) => {
      const file = path.join(root, rel);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, text, "utf8");
      return createHash("sha256").update(text).digest("hex");
    };
    const entry = (rel: string, module: string, references: string[] = []) => ({
      path: rel,
      sha256: write(rel, `# ${module}\n`),
      module,
      stories: [],
      rules: [],
      imports: [],
      references: references.map((target) => ({ target })),
    });
    const specs = [
      entry("spec/index.md", "index", ["./other?plain=1#top", "./other", "./my%20spec.md", "./sub", "./sub/", "./other.md#anchor"]),
      entry("spec/other.md", "other"),
      entry("spec/my spec.md", "mySpec"),
      entry("spec/sub/index.md", "sub"),
    ];
    write("formal/spec-catalog.json", `${JSON.stringify({ specs }, null, 2)}\n`);
    write("formal/requirements.json", `${JSON.stringify({
      source: { path: "spec/index.md", sha256: specs[0]!.sha256 },
      sections: [{ section: 1, heading: "Index", sourceText: "Index", owners: ["spec/index.md"] }],
    }, null, 2)}\n`);
    write("formal/model-map.json", `${JSON.stringify({ models: [] }, null, 2)}\n`);
    write("formal/legacy-reconciliation.json", `${JSON.stringify({ models: {} }, null, 2)}\n`);
    fs.copyFileSync(path.join(import.meta.dirname, "..", "..", "..", "formal", "check.ts"), path.join(root, "formal", "check.ts"));

    const run = spawnSync(process.execPath, [path.join(root, "formal", "check.ts")], { cwd: root, encoding: "utf8" });
    expect(run.stderr).toBe("");
    expect(run.status).toBe(0);
    expect(run.stdout).toContain("formal inventories: 4 specs");
  });
});
