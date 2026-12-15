import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseGradleModules } from "../stories.ts";

describe("parseGradleModules", () => {
  it("an included build is not a module of this build", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-gradle-"));
    try {
      fs.writeFileSync(path.join(root, "settings.gradle.kts"), 'include(":app", ":lib")\nincludeBuild("other-build")\nincludeFlat("flat")\n');
      expect(parseGradleModules(root)).toEqual(["app", "lib"]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
