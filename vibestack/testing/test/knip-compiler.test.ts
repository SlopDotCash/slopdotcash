import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, describe, expect, it } from "vitest";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "vs-knip-"));
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

type KnipConfig = { compilers: { ts: (text: string, filePath: string) => string } };

describe("knip compileTs", () => {
  it("marks an export named only by a sibling .proof.dfy as used in-file", async () => {
    const file = path.join(root, "helper.ts");
    fs.writeFileSync(path.join(root, "helper.proof.dfy"), "method M() { helper }\n", "utf8");
    const config = (await import(pathToFileURL(path.join(import.meta.dirname, "..", "..", "..", "knip.config.js")).href) as { default: KnipConfig }).default;
    const text = "export const helper = 1;\n";
    expect(config.compilers.ts(text, file)).toContain("void helper");
    const plain = path.join(root, "plain.ts");
    expect(config.compilers.ts(text, plain)).toBe(text);
  });
});
