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

describe("formal/check defined names", () => {
  it("does not count a constructor payload type as defined by the spec", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "vs-formal-defined-"));
    tempDirs.push(root);
    const write = (rel: string, text: string) => {
      const file = path.join(root, rel);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, text, "utf8");
      return createHash("sha256").update(text).digest("hex");
    };
    const indexSha = write("spec/index.md", "# Index\nCreated\n");
    const legacySha = write("formal/legacy.qnt", "type Event =\n  | Created(owner: Address)\n  | Deleted\n");
    write("formal/spec-catalog.json", `${JSON.stringify({ specs: [{ path: "spec/index.md", sha256: indexSha, module: "index", stories: [], rules: [], imports: [], references: [] }] }, null, 2)}\n`);
    write("formal/requirements.json", `${JSON.stringify({ source: { path: "spec/index.md", sha256: indexSha }, sections: [{ section: 1, heading: "Index", sourceText: "Index", owners: ["spec/index.md"] }] }, null, 2)}\n`);
    write("formal/model-map.json", `${JSON.stringify({ models: [{ sourcePath: "legacy.qnt", retainedPath: "formal/legacy.qnt", sha256: legacySha, actions: ["Created", "Address"], scenarios: [], targetAreas: [], candidateSuccessorSpecs: ["spec/index.md"] }] }, null, 2)}\n`);
    const rule = (defs: string[]) => ({ status: "rule", spec: "formal/legacy.qnt", defs, note: "carried" });
    write("formal/legacy-reconciliation.json", `${JSON.stringify({ models: { "legacy.qnt": { actions: { Created: rule(["Created"]), Address: rule(["Address"]) }, scenarios: {} } } }, null, 2)}\n`);
    fs.copyFileSync(path.join(import.meta.dirname, "..", "..", "..", "formal", "check.ts"), path.join(root, "formal", "check.ts"));

    const run = spawnSync(process.execPath, [path.join(root, "formal", "check.ts")], { cwd: root, encoding: "utf8" });
    expect(run.status).toBe(1);
    expect(run.stderr).toContain("names Address, which formal/legacy.qnt does not define");
    expect(run.stderr).not.toContain("names Created");
  });
});
