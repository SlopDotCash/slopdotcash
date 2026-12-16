import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { loadTokens } from "../project.ts";
import { colorNames } from "../tokens.ts";

const tempDirs: string[] = [];
function tokensDir(prefix: string): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "vs-tokens-bom-"));
  tempDirs.push(root);
  const colors = Object.fromEntries(colorNames.map((name) => [name, "oklch(0.5 0.1 250)"]));
  const tokens = {
    color: { light: colors, dark: colors },
    radius: "0.5rem",
    font: { sans: "Inter", mono: "JetBrains Mono" },
  };
  fs.writeFileSync(path.join(root, "tokens.json"), prefix + JSON.stringify(tokens));
  return root;
}
afterAll(() => {
  for (const dir of tempDirs) fs.rmSync(dir, { recursive: true, force: true });
});

describe("design tokens with a byte order mark", () => {
  it("reads a BOM-prefixed tokens.json", () => {
    expect(loadTokens(tokensDir("\uFEFF")).radius).toBe("0.5rem");
  });

  it("still reads a plain tokens.json", () => {
    expect(loadTokens(tokensDir("")).radius).toBe("0.5rem");
  });
});
