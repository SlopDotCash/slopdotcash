import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { loadThemeCss } from "../src/preview.ts";

const tmpDirs: string[] = [];

afterEach(() => {
  for (const dir of tmpDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

function projectRoot(name: string): string {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), "preview-theme-"));
  tmpDirs.push(parent);
  const root = path.join(parent, name);
  fs.mkdirSync(path.join(root, "src"), { recursive: true });
  fs.mkdirSync(path.join(root, "node_modules", "tailwindcss"), { recursive: true });
  const tokens = [
    "../../../packages/design-system/tokens.json",
    "../../../../../template/packages/design-system/tokens.json",
    "../../../../../packages/design-system/tokens.json",
  ].map((file) => path.resolve(import.meta.dirname, file)).find((file) => fs.existsSync(file));
  if (!tokens) throw new Error("design-system tokens.json not found");
  fs.copyFileSync(tokens, path.join(root, "tokens.json"));
  return root;
}

describe("loadThemeCss", () => {
  it("carries a project path holding replacement patterns into the theme CSS literally", () => {
    for (const name of ["my$&app", "a$'b", "a$$b", "a$`b"]) {
      const root = projectRoot(name);
      const css = loadThemeCss(root, [root], true);
      const quoted = (file: string) => JSON.stringify(file.replaceAll("\\", "/"));
      expect(css).toContain(`@import ${quoted(path.join(root, "node_modules", "tailwindcss", "index.css"))} source(none);`);
      expect(css).toContain(`@source ${quoted(path.join(root, "src"))};`);
      expect(css).not.toContain('@import "./tokens.css";');
    }
  });
});
