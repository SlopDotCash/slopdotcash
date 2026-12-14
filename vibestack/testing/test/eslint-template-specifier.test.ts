import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { withWorkspaceBarrels } from "../../eslint.ts";

const tempDirs: string[] = [];
afterEach(() => {
  while (tempDirs.length > 0) fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
});

describe("barrel template specifier", () => {
  it("flags a subpath import built from a template of string literals", async () => {
    const { ESLint } = await import("eslint");
    const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-barrel-template-")));
    tempDirs.push(root);
    const write = (rel: string, content: string) => {
      const target = path.join(root, rel);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, content, "utf8");
    };
    write("package.json", JSON.stringify({ name: "template-root", type: "module", private: true }));
    write("pnpm-workspace.yaml", 'packages: ["packages/*"]\n');
    write("packages/alpha/package.json", JSON.stringify({
      name: "@scope/alpha",
      type: "module",
      exports: { ".": "./src/index.js", "./sub": "./src/sub.js" },
    }));
    const lint = new ESLint({
      cwd: root,
      overrideConfigFile: true,
      overrideConfig: withWorkspaceBarrels([], { root }) as never,
    });
    const flagged = await lint.lintText('export const load = () => import(`@scope/alpha${"/sub"}`);\n', {
      filePath: path.join(root, "src/load.js"),
    });
    expect(flagged[0]!.messages.filter((m) => m.ruleId === "barrel/no-subpath-imports")).toHaveLength(1);
    const clean = await lint.lintText("export const load = () => import(`@scope/alpha`);\n", {
      filePath: path.join(root, "src/load.js"),
    });
    expect(clean[0]!.messages.filter((m) => m.ruleId === "barrel/no-subpath-imports")).toHaveLength(0);
  });
});
