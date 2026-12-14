import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { vibestackConfig } from "../../eslint.ts";

const tempDirs: string[] = [];
afterEach(() => {
  while (tempDirs.length > 0) fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
});

async function lint(root: string, rel: string, code: string, ruleId: string): Promise<number> {
  const { ESLint } = await import("eslint");
  const eslint = new ESLint({
    cwd: root,
    overrideConfigFile: true,
    overrideConfig: vibestackConfig({ root, plugins: {} }) as never,
  });
  const [result] = await eslint.lintText(code, { filePath: path.join(root, rel) });
  return result!.messages.filter((message) => message.ruleId === ruleId).length;
}

function workspace(): string {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-computed-member-")));
  tempDirs.push(root);
  fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "computed-root", type: "module", private: true }));
  fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), 'packages: ["apps/*"]\n');
  return root;
}

describe("computed member calls", () => {
  it("flags a snapshot matcher and a mock spelled with brackets", async () => {
    const root = workspace();
    const flagged = 'expect(value)["toMatchSnapshot"]();\nvi["mock"]("./own.js");\n';
    expect(await lint(root, "apps/demo/test/check.js", flagged, "code/tests")).toBe(2);
    const clean = 'expect(value)["toEqual"](1);\nvi["mock"]("react");\n';
    expect(await lint(root, "apps/demo/test/check.js", clean, "code/tests")).toBe(0);
  });

  it("flags postMessage to any origin spelled with brackets", async () => {
    const root = workspace();
    expect(await lint(root, "apps/demo/src/page.js", 'parent["postMessage"](message, "*");\n', "code/hazards")).toBe(1);
    expect(await lint(root, "apps/demo/src/page.js", 'parent["postMessage"](message, "https://example.com");\n', "code/hazards")).toBe(0);
  });
});
