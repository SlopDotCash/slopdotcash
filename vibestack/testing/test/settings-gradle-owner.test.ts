import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { detectOwnerLang, OWNER_MANIFEST_FILES } from "../../config.ts";

const dirWith = (name?: string) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-owner-"));
  if (name) fs.writeFileSync(path.join(dir, name), "");
  return dir;
};

describe("settings-only Gradle owners", () => {
  it("are Kotlin owners", () => {
    expect(detectOwnerLang(dirWith("settings.gradle.kts"))).toBe("kotlin");
    expect(detectOwnerLang(dirWith("settings.gradle"))).toBe("kotlin");
    expect(detectOwnerLang(dirWith("build.gradle.kts"))).toBe("kotlin");
    expect(detectOwnerLang(dirWith())).toBeUndefined();
    expect(OWNER_MANIFEST_FILES).toContain("settings.gradle.kts");
    expect(OWNER_MANIFEST_FILES).toContain("settings.gradle");
  });
});
