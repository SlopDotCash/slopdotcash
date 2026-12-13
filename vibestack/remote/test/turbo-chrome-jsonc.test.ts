import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { turboPassesChrome } from "../cli.ts";

describe("turboPassesChrome turbo.jsonc", () => {
  it("reads a strict turbo.jsonc with comments and trailing commas, not only turbo.json", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vsr-turbo-jsonc-"));
    try {
      const withJsonc = (text: string) => { fs.writeFileSync(path.join(dir, "turbo.jsonc"), text); return turboPassesChrome(dir); };
      expect(turboPassesChrome(dir)).toBe(true);
      expect(withJsonc('{\n  // keep env strict\n  "globalPassThroughEnv": ["QUINT_HOME",],\n}\n')).toBe(false);
      expect(withJsonc('{ "globalPassThroughEnv": ["https://example.com", "CHROME"] }')).toBe(true);
      expect(withJsonc('/* loose */ { "envMode": "loose", }')).toBe(true);
      fs.writeFileSync(path.join(dir, "turbo.json"), JSON.stringify({ globalPassThroughEnv: ["QUINT_HOME"] }));
      expect(turboPassesChrome(dir)).toBe(false);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
