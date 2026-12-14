import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { vibestackConfig } from "../../eslint.ts";

const tempDirs: string[] = [];
afterEach(() => {
  while (tempDirs.length > 0) fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
});

describe("secret default", () => {
  it("flags a default concatenated or interpolated from string literals", async () => {
    const { ESLint } = await import("eslint");
    const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-secret-default-")));
    tempDirs.push(root);
    fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "secret-root", type: "module", private: true }));
    fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), 'packages: ["apps/*"]\n');
    const eslint = new ESLint({
      cwd: root,
      overrideConfigFile: true,
      overrideConfig: vibestackConfig({ root, plugins: {} }) as never,
    });
    const code = [
      'export const a = process.env.API_SECRET ?? "hard" + "coded";',
      'export const b = process.env[`DB_PASSWORD`] ?? `fall${"back"}`;',
      'export const c = process.env.API_SECRET ?? "";',
      "export const d = process.env.API_SECRET;",
      "",
    ].join("\n");
    const [result] = await eslint.lintText(code, { filePath: path.join(root, "apps/demo/src/config.js") });
    expect(result!.messages.filter((message) => message.ruleId === "code/secrets")).toHaveLength(2);
  });
});
