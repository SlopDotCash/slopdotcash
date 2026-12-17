import fs from "node:fs";
import path from "node:path";
import { afterAll, expect, it } from "vitest";
import { kotlinTarget } from "../kotlin.ts";
import { createTempTracker, makeTestMemory, makeTestOwnerConfig } from "./_helpers.ts";

const temps = createTempTracker();
afterAll(() => temps.cleanup());

it("fails instead of passing when every generated Kotlin test lacks its bridge", async () => {
  const root = temps.makeTempDir("vs-kotlin-missing-bridge-");
  const ownerDir = path.join(root, "android");
  fs.mkdirSync(path.join(ownerDir, "gen", "test"), { recursive: true });
  fs.writeFileSync(path.join(ownerDir, "gen", "test", "CounterTest.kt"), "package vibestack.gen\nclass CounterTest { fun runAll() {} }\n");
  const fakeBin = path.join(root, "bin");
  fs.mkdirSync(fakeBin, { recursive: true });
  for (const name of ["kotlinc", "java"]) {
    fs.writeFileSync(path.join(fakeBin, name), "#!/bin/sh\nif [ \"$1\" = \"-version\" ]; then echo fake; fi\nexit 0\n", { mode: 0o755 });
  }
  const previousPath = process.env.PATH ?? "";
  process.env.PATH = `${fakeBin}${path.delimiter}${previousPath}`;
  try {
    const result = await kotlinTarget.runTests?.({
      root,
      ownerDir,
      dirPrefix: "android",
      owner: makeTestOwnerConfig("kotlin", "skip", "custom", { area: "android", dir: "android" }),
      specs: [],
      mode: "normal",
      fresh: true,
      memory: makeTestMemory(root),
    });
    expect(result?.ok).toBe(false);
    expect(result?.summary).toContain("missing bridge");
    expect(result?.summary).toContain("CounterTest.kt");
  } finally {
    process.env.PATH = previousPath;
  }
});
