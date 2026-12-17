import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseGradleIncludedModules } from "../registry.ts";
describe("parseGradleIncludedModules", () => {
  it("lists each module once across both settings files", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-gradle-"));
    try {
      fs.writeFileSync(path.join(root, "settings.gradle.kts"), 'include(":app", ":lib:core")\ninclude(":app")\n');
      fs.writeFileSync(path.join(root, "settings.gradle"), "include ':app', ':extra'\n");
      expect(parseGradleIncludedModules(root)).toEqual(["app", "lib/core", "extra"]);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
});
