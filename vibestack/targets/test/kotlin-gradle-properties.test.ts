import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { kotlinTarget } from "../kotlin.ts";
import { collectTargetFastStamps } from "../stamps.ts";

const tempDirs: string[] = [];
afterAll(() => {
  for (const dir of tempDirs) fs.rmSync(dir, { recursive: true, force: true });
});

describe("Kotlin Gradle properties inputs", () => {
  it("stamps gradle.properties and the wrapper properties as Kotlin inputs", () => {
    const ownerDir = fs.mkdtempSync(path.join(os.tmpdir(), "vs-kotlin-properties-"));
    tempDirs.push(ownerDir);
    fs.mkdirSync(path.join(ownerDir, "gradle", "wrapper"), { recursive: true });
    fs.writeFileSync(path.join(ownerDir, "build.gradle.kts"), "");
    fs.writeFileSync(path.join(ownerDir, "gradle.properties"), "org.gradle.jvmargs=-Xmx1g\n");
    fs.writeFileSync(
      path.join(ownerDir, "gradle", "wrapper", "gradle-wrapper.properties"),
      "distributionUrl=https://services.gradle.org/distributions/gradle-8.0-bin.zip\n",
    );

    const stamped = kotlinTarget.fastStamps?.(ownerDir, ownerDir).map(([file]) => file) ?? [];
    expect(stamped).toContain("gradle.properties");
    expect(stamped).toContain("gradle/wrapper/gradle-wrapper.properties");
    const fastStamped = collectTargetFastStamps("kotlin", ownerDir, ownerDir).map(([file]) => file);
    expect(fastStamped).toContain("gradle.properties");
    expect(fastStamped).toContain("gradle/wrapper/gradle-wrapper.properties");

    const before = kotlinTarget.inputFingerprint?.(ownerDir, "types", "normal");
    fs.writeFileSync(path.join(ownerDir, "gradle.properties"), "org.gradle.jvmargs=-Xmx2g\n");
    expect(kotlinTarget.inputFingerprint?.(ownerDir, "types", "normal")).not.toBe(before);
  });
});
