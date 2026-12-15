import fs from "node:fs";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { kotlinTarget } from "../kotlin.ts";
import { swiftTarget } from "../swift.ts";
import { createTempTracker, makeTestMemory, makeTestOwnerConfig } from "./_helpers.ts";

const temps = createTempTracker();
afterAll(() => temps.cleanup());

/** Runs `body` with PATH holding only a fake `tool`, so no Gradle/swift is findable. */
async function withOnlyTool<T>(tool: string, body: () => Promise<T>): Promise<T> {
  const bin = temps.makeTempDir("vs-native-bin-");
  fs.writeFileSync(path.join(bin, tool), "#!/bin/sh\necho fake 1.0.0\n", { mode: 0o755 });
  const prevPath = process.env.PATH;
  const prevCi = process.env.CI;
  process.env.PATH = bin;
  process.env.CI = "1";
  try {
    return await body();
  } finally {
    if (prevPath === undefined) delete process.env.PATH;
    else process.env.PATH = prevPath;
    if (prevCi === undefined) delete process.env.CI;
    else process.env.CI = prevCi;
  }
}

describe("native typecheck with nothing to run", () => {
  it("does not pass a Gradle project on kotlinc alone when there are no bridges to check", async () => {
    const root = temps.makeTempDir("vs-kotlin-nothing-");
    fs.writeFileSync(path.join(root, "build.gradle.kts"), "plugins { kotlin(\"jvm\") }\n");
    const res = await withOnlyTool("kotlinc", () => kotlinTarget.typecheck!({
      root,
      ownerDir: root,
      dirPrefix: "",
      owner: makeTestOwnerConfig("kotlin", "skip", "custom"),
      memory: makeTestMemory(root),
    }));
    expect(res?.ok).toBe(false);
    expect(res?.summary).toContain("Kotlin toolchain is not installed");
    expect(res?.cacheable).toBe(false);
  });

  it("does not pass a Swift package on swiftc alone when there are no bridges to check", async () => {
    const root = temps.makeTempDir("vs-swift-nothing-");
    fs.writeFileSync(path.join(root, "Package.swift"), "// swift-tools-version: 5.9\n");
    const res = await withOnlyTool("swiftc", () => swiftTarget.typecheck!({
      root,
      ownerDir: root,
      dirPrefix: "",
      owner: makeTestOwnerConfig("swift", "skip", "custom"),
      memory: makeTestMemory(root),
    }));
    expect(res?.ok).toBe(false);
    expect(res?.summary).toContain("Swift toolchain is not installed");
    expect(res?.cacheable).toBe(false);
  });
});
