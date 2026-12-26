import fs from "node:fs";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import type { ResolvedOwnerConfig } from "../../config.ts";
import { ensureTargetsLoaded, getTarget } from "../index.ts";
import { emitKotlinModule, kotlinTarget } from "../kotlin.ts";
import { emitSwiftModule, swiftTarget } from "../swift.ts";
import {
  compileSpecMarkdown,
  createTempTracker,
  makeTestMemory,
  makeTestOwnerConfig,
  writeEmittedFiles,
} from "./_helpers.ts";

const temps = createTempTracker();
const makeTempDir = temps.makeTempDir;

afterAll(() => temps.cleanup());

const COUNTER_SPEC_MD = `# Counter

## Types

### Counter types

\`\`\`quint
type Mode = Ready | Frozen

type State = {
  mode: Mode,
  count: int
}
\`\`\`

## Initial state

### Starts ready at zero

\`\`\`quint
pure val initial: State = { mode: Ready, count: 0 }
\`\`\`

## Transitions

### Increment counter

\`\`\`quint
pure def canIncrement(s: State, delta: int): bool =
  s.mode == Ready and delta > 0

pure def increment(s: State, delta: int): State =
  { ...s, count: s.count + delta }
\`\`\`

### Freeze counter

\`\`\`quint
pure def canFreeze(s: State): bool =
  s.mode == Ready

pure def freeze(s: State): State =
  { ...s, mode: Frozen }
\`\`\`

## Rules

### Count never goes negative

\`\`\`quint
pure def alwaysNonNegative(s: State): bool = s.count >= 0
\`\`\`
`;

function makeSwiftOwner(overrides: Partial<ResolvedOwnerConfig> = {}): ResolvedOwnerConfig {
  return makeTestOwnerConfig("swift", "skip", "custom", {
    area: "ios",
    dir: "ios",
    ...overrides,
  });
}

function makeKotlinOwner(overrides: Partial<ResolvedOwnerConfig> = {}): ResolvedOwnerConfig {
  return makeTestOwnerConfig("kotlin", "skip", "custom", {
    area: "android",
    dir: "android",
    ...overrides,
  });
}

async function expectCustomTestPass(
  target: typeof swiftTarget,
  root: string,
  ownerDir: string,
  dirPrefix: string,
  owner: ResolvedOwnerConfig,
  specs: Parameters<NonNullable<typeof swiftTarget.runTests>>[0]["specs"],
  memory: ReturnType<typeof makeTestMemory>,
) {
  const res = await target.runTests?.({ root, ownerDir, dirPrefix, owner, specs, mode: "normal", fresh: true, memory });
  expect(res?.ok, res?.detail).toBe(true);
  expect(res?.summary).toContain("custom tests pass");
}

describe("Swift and Kotlin TargetBackends", () => {
  it("registers swiftTarget and kotlinTarget in the target registry", async () => {
    await ensureTargetsLoaded(["swift", "kotlin"]);
    expect(getTarget("swift")).toBe(swiftTarget);
    expect(getTarget("kotlin")).toBe(kotlinTarget);
    expect(swiftTarget.isTestFile?.("Tests/CounterTests.swift")).toBe(true);
    expect(swiftTarget.isTestFile?.("Sources/Counter.swift")).toBe(false);
    expect(kotlinTarget.isTestFile?.("test/CounterTest.kt")).toBe(true);
    expect(kotlinTarget.isTestFile?.("src/Counter.kt")).toBe(false);
  });

  it("emits idiomatic Swift 6, typechecks with swiftc 6.3.1, replays Quint traces, and runs self-tests + custom testCommand", async () => {
    const { specs, models, model } = await compileSpecMarkdown(makeTempDir, "counter", COUNTER_SPEC_MD, "vs-swift");
    const emittedMod = emitSwiftModule(model.ir);

    expect(emittedMod.bridgePath).toBe("CounterBridge.swift");
    expect(emittedMod.testPath).toBe("Tests/CounterTests.swift");
    expect(emittedMod.bridgeContent).toContain("Codable, Equatable, Hashable, Sendable");
    expect(emittedMod.bridgeContent).toContain("public enum CounterCoreError");
    expect(emittedMod.bridgeContent).toContain("public enum CounterEvent");
    expect(emittedMod.bridgeContent).toContain("public enum CounterSpec");
    expect(emittedMod.bridgeContent).toContain("public static func parseState");
    expect(emittedMod.bridgeContent).toContain("public static func parseEvent");
    expect(emittedMod.bridgeContent).toContain("public protocol CounterBridge: Sendable");
    expect(emittedMod.bridgeContent).toContain("public struct ReferenceCounterBridge: CounterBridge");

    const root = makeTempDir("vs-swift-live-");
    const ownerDir = path.join(root, "ios");
    const owner = makeSwiftOwner();
    const emitted = await swiftTarget.emitOwner({
      root,
      ownerDir,
      namespace: "ios",
      owner,
      specs,
      models,
      needed: ["counter"],
    });
    writeEmittedFiles(path.join(ownerDir, "gen"), emitted.files);

    const mem = makeTestMemory(root);
    const tc1 = await swiftTarget.typecheck({
      root,
      ownerDir,
      dirPrefix: "ios",
      owner,
      memory: mem,
    });
    expect(tc1?.ok, tc1?.detail).toBe(true);

    const tc2 = await swiftTarget.typecheck({
      root,
      ownerDir,
      dirPrefix: "ios",
      owner,
      memory: mem,
    });
    expect(tc2?.ok, tc2?.detail).toBe(true);
    expect(tc2?.summary).toContain("(cached)");

    const counterSpec = specs.find((s) => s.name === "counter")!;
    const validTraces = [[
      { state: { mode: "Ready", count: 0 } },
      { event: { type: "increment", delta: 3 }, state: { mode: "Ready", count: 3 } },
      { event: { type: "freeze" }, state: { mode: "Frozen", count: 3 } },
    ]];

    const replay1 = await swiftTarget.replay?.({
      root,
      ownerDir,
      owner,
      spec: counterSpec,
      model,
      traces: validTraces,
      wireRoundtrip: true,
      memory: mem,
    });
    expect(replay1?.ok, replay1?.detail).toBe(true);
    expect(replay1?.summary).toContain("generated Swift agrees with Quint");

    const replay2 = await swiftTarget.replay?.({
      root,
      ownerDir,
      owner,
      spec: counterSpec,
      model,
      traces: validTraces,
      wireRoundtrip: true,
      memory: mem,
    });
    expect(replay2?.ok, replay2?.detail).toBe(true);
    expect(replay2?.summary).toContain("(cached)");

    const badTraces = [[
      { state: { mode: "Ready", count: 0 } },
      { event: { type: "increment", delta: 3 }, state: { mode: "Ready", count: 99 } },
    ]];
    const badReplay = await swiftTarget.replay?.({
      root,
      ownerDir,
      owner,
      spec: counterSpec,
      model,
      traces: badTraces,
      memory: mem,
    });
    expect(badReplay?.ok).toBe(false);
    expect(badReplay?.detail).toContain("state mismatch");

    const selfTests = await swiftTarget.runTests?.({
      root,
      ownerDir,
      dirPrefix: "ios",
      owner,
      specs,
      mode: "normal",
      fresh: true,
      memory: mem,
    });
    expect(selfTests?.ok, selfTests?.detail).toBe(true);

    await expectCustomTestPass(swiftTarget, root, ownerDir, "ios", makeSwiftOwner({ testCommand: "echo custom-swift-ok" }), specs, mem);

    const fp = await swiftTarget.fingerprint(ownerDir);
    expect(fp.id).toBe("swift");
    expect(fp.version).not.toBe("unknown");
    expect(swiftTarget.fastStamps?.(root, ownerDir).length).toBeGreaterThan(0);
    expect(swiftTarget.inputFingerprint?.(ownerDir, "types", "normal")).toBeTruthy();
  }, 60_000);

  it("emits idiomatic Kotlin, handles missing toolchain gracefully, and supports ./gradlew, kotlinc, and testCommand", async () => {
    const { specs, models, model } = await compileSpecMarkdown(makeTempDir, "counter", COUNTER_SPEC_MD, "vs-kotlin");
    const emittedMod = emitKotlinModule(model.ir);

    expect(emittedMod.bridgePath).toBe("CounterBridge.kt");
    expect(emittedMod.testPath).toBe("test/CounterTest.kt");
    expect(emittedMod.bridgeContent).toContain("package vibestack.gen");
    expect(emittedMod.bridgeContent).toContain("@Serializable");
    expect(emittedMod.bridgeContent).toContain("sealed interface CounterEvent");
    expect(emittedMod.bridgeContent).toContain("data class State(");
    expect(emittedMod.bridgeContent).toContain("sealed class CounterCoreError");
    expect(emittedMod.bridgeContent).toContain("object CounterSpec");
    expect(emittedMod.bridgeContent).toContain("fun parseState(json: String)");
    expect(emittedMod.bridgeContent).toContain("fun parseEvent(json: String)");
    expect(emittedMod.bridgeContent).toContain("interface CounterBridge");
    expect(emittedMod.bridgeContent).toContain("class ReferenceCounterBridge");

    const root = makeTempDir("vs-kotlin-live-");
    const ownerDir = path.join(root, "android");
    const owner = makeKotlinOwner();
    const emitted = await kotlinTarget.emitOwner({
      root,
      ownerDir,
      namespace: "android",
      owner,
      specs,
      models,
      needed: ["counter"],
    });
    writeEmittedFiles(path.join(ownerDir, "gen"), emitted.files);

    const counterSpec = specs.find((s) => s.name === "counter")!;
    const prevPath = process.env.PATH ?? "";
    const prevCi = process.env.CI;
    try {
      // Empty PATH without kotlinc/gradle -> graceful skip locally, fail in CI
      process.env.PATH = "/nonexistent-bin";
      delete process.env.CI;
      const localSkipTc = await kotlinTarget.typecheck({
        root,
        ownerDir,
        dirPrefix: "android",
        owner,
        memory: makeTestMemory(root),
      });
      expect(localSkipTc?.ok).toBe(true);
      expect(localSkipTc?.summary).toContain("skipped");

      const localSkipReplay = await kotlinTarget.replay?.({
        root,
        ownerDir,
        owner,
        spec: counterSpec,
        model,
        traces: [[{ state: { mode: "Ready", count: 0 } }]],
        memory: makeTestMemory(root),
      });
      expect(localSkipReplay?.ok).toBe(true);
      expect(localSkipReplay?.summary).toContain("skipped");

      process.env.CI = "true";
      const ciFailTc = await kotlinTarget.typecheck({
        root,
        ownerDir,
        dirPrefix: "android",
        owner,
        memory: makeTestMemory(root),
      });
      expect(ciFailTc?.ok).toBe(false);
      delete process.env.CI;

      // Executable ./gradlew wrapper in ownerDir
      fs.writeFileSync(path.join(ownerDir, "build.gradle.kts"), "plugins { kotlin(\"jvm\") }\n", "utf8");
      const gradleLog = path.join(root, "gradlew-args.txt");
      fs.writeFileSync(
        path.join(ownerDir, "gradlew"),
        `#!/bin/sh\nif [ "$1" = "--version" ]; then echo "Gradle 8.10"; exit 0; fi\necho "$*" >> "${gradleLog}"\nexit 0\n`,
        { mode: 0o755 },
      );

      const mem = makeTestMemory(root);
      const gradleTc = await kotlinTarget.typecheck({
        root,
        ownerDir,
        dirPrefix: "android",
        owner,
        memory: mem,
      });
      expect(gradleTc?.ok, gradleTc?.detail).toBe(true);
      expect(fs.readFileSync(gradleLog, "utf8")).toContain("compileKotlin");

      const gradleTests = await kotlinTarget.runTests?.({
        root,
        ownerDir,
        dirPrefix: "android",
        owner,
        specs,
        mode: "normal",
        fresh: true,
        memory: mem,
      });
      expect(gradleTests?.ok, gradleTests?.detail).toBe(true);
      expect(fs.readFileSync(gradleLog, "utf8")).toContain("test");

      // Mock kotlinc + java on PATH for replay
      const fakeBin = path.join(root, "fake-kt");
      fs.mkdirSync(fakeBin, { recursive: true });
      fs.writeFileSync(
        path.join(fakeBin, "kotlinc"),
        `#!/bin/sh\nif [ "$1" = "-version" ]; then echo "kotlinc-jvm 2.1.0"; exit 0; fi\nexit 0\n`,
        { mode: 0o755 },
      );
      fs.writeFileSync(
        path.join(fakeBin, "java"),
        `#!/bin/sh\nif [ "$1" = "-version" ]; then echo "openjdk 21"; exit 0; fi\nexit 0\n`,
        { mode: 0o755 },
      );
      process.env.PATH = `${fakeBin}${path.delimiter}${prevPath}`;

      const replayOk = await kotlinTarget.replay?.({
        root,
        ownerDir,
        owner,
        spec: counterSpec,
        model,
        traces: [[{ state: { mode: "Ready", count: 0 } }]],
        wireRoundtrip: true,
        memory: mem,
      });
      expect(replayOk?.ok, replayOk?.detail).toBe(true);
      expect(replayOk?.summary).toContain("generated Kotlin agrees with Quint");

      await expectCustomTestPass(kotlinTarget, root, ownerDir, "android", makeKotlinOwner({ testCommand: "echo custom-kotlin-ok" }), specs, mem);

      const fp = await kotlinTarget.fingerprint(ownerDir);
      expect(fp.id).toBe("kotlin");
      expect(kotlinTarget.fastStamps?.(root, ownerDir).length).toBeGreaterThan(0);
      expect(kotlinTarget.inputFingerprint?.(ownerDir, "types", "normal")).toBeTruthy();
    } finally {
      process.env.PATH = prevPath;
      if (prevCi !== undefined) process.env.CI = prevCi;
      else delete process.env.CI;
    }
  });

  // SPEC.md, "One spec tree"
  it("replays Kotlin traces step by step: a wrong state and a disabled event fail, a correct trace passes", async () => {
    const { specs, models, model } = await compileSpecMarkdown(makeTempDir, "counter", COUNTER_SPEC_MD, "vs-kotlin-replay");
    const root = makeTempDir("vs-kotlin-replay-live-");
    const ownerDir = path.join(root, "android");
    const owner = makeKotlinOwner();
    const emitted = await kotlinTarget.emitOwner({
      root,
      ownerDir,
      namespace: "android",
      owner,
      specs,
      models,
      needed: ["counter"],
    });
    writeEmittedFiles(path.join(ownerDir, "gen"), emitted.files);
    const counterSpec = specs.find((s) => s.name === "counter")!;
    const replay = (traces: unknown) => kotlinTarget.replay?.({
      root,
      ownerDir,
      owner,
      spec: counterSpec,
      model,
      traces: traces as never,
      wireRoundtrip: true,
      memory: makeTestMemory(root),
    });

    const good = await replay([[
      { state: { mode: "Ready", count: 0 } },
      { event: { type: "increment", delta: 3 }, state: { mode: "Ready", count: 3 } },
      { event: { type: "freeze" }, state: { mode: "Frozen", count: 3 } },
    ]]);
    if (good?.summary.includes("skipped") || good?.summary.includes("not installed")) return;
    expect(good?.ok, good?.detail).toBe(true);
    expect(good?.summary).toContain("generated Kotlin agrees with Quint");

    const wrongState = await replay([[
      { state: { mode: "Ready", count: 0 } },
      { event: { type: "increment", delta: 3 }, state: { mode: "Ready", count: 99 } },
    ]]);
    expect(wrongState?.ok).toBe(false);
    expect(wrongState?.detail).toContain("state mismatch");

    const disabled = await replay([[
      { state: { mode: "Ready", count: 0 } },
      { event: { type: "freeze" }, state: { mode: "Frozen", count: 0 } },
      { event: { type: "increment", delta: 1 }, state: { mode: "Frozen", count: 1 } },
    ]]);
    expect(disabled?.ok).toBe(false);
    expect(disabled?.detail).toContain("enabled");
  }, 600_000);
});
