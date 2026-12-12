import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, describe, expect, it } from "@effect/vitest";
import { copyLocalImports } from "../../compare.ts";
import { loadConfig, OWNER_MANIFEST_FILES, ownerConfigFor, validateOwnerDir } from "../../config.ts";
import { isExploreExcludedPath, nonTsExploreInputs, resolveExplorePlan } from "../../explore.ts";
import { CHECK_MANIFEST_VERSION, GEN_MANIFEST_VERSION, genManifestInputs, writeCheckManifest, writeGenManifest } from "../../gen-fast.ts";
import type { Model } from "../../gen.ts";
import type { Held } from "../../kinds.ts";
import { mutateSpec } from "../../mutate.ts";
import type { Spec } from "../../parse.ts";
import { check, nextStep, parseCheckArgs, runOwnerTestsStages, runOwnerVerifyStages } from "../../pipeline.ts";
import { emitTargetOwners, mirrorGen, publishGen } from "../../units.ts";
import { codeDirs, owner, packageCode, servedAt } from "../../util.ts";
import { getTarget, loadTarget, registerTarget, unregisterTarget, type EmitContext, type TargetBackend, type VerifyRequest } from "../index.ts";
import {
  clearToolVersionCache,
  computeOwnerFingerprint,
  parseCargoRunCommand,
  probeToolVersion,
  resolveCargoTargetExecutable,
  resolveDirectCargoCommand,
} from "../shared.ts";
import { createTempTracker, writeTestFiles } from "./_helpers.ts";

const temps = createTempTracker();

function makeProject(files: Record<string, string>): string {
  const root = temps.makeTempDir("vibestack-core-perf-");
  writeTestFiles(root, files);
  return root;
}

function stagedCounterGen(root: string, extra: readonly [string, string][] = []): Map<string, string> {
  return new Map<string, string>([
    [path.join(root, "gen/package.json"), '{"type":"module"}\n'],
    [path.join(root, "gen/_machine.ts"), "export const m = 1;\n"],
    [path.join(root, "gen/counter.ts"), "export const initial = { count: 0 };\n"],
    ...extra.map(([rel, content]): [string, string] => [path.join(root, rel), content]),
  ]);
}

afterEach(() => {
  temps.cleanup();
  clearToolVersionCache();
});

describe("root owner dir '.' and config faces/explore extensions", () => {
  it("canonicalizes dir '.' and './' to root '' and rejects duplicate root ownership", () => {
    expect(validateOwnerDir(".", "spec.owners.app", "vibestack.json")).toBe("");
    expect(validateOwnerDir("./", "spec.owners.app", "vibestack.json")).toBe("");

    const pyRoot = makeProject({
      "vibestack.json": JSON.stringify({
        defaults: { lang: "python" },
        spec: {
          owners: {
            counter: {
              dir: ".",
              lang: "python",
              drivers: { counter: "uv run python tests/drivers/counter.py" },
            },
          },
        },
      }),
      "pyproject.toml": '[project]\nname = "counter"\n',
      "spec/counter/index.md": "# Counter\n",
    });

    const cfg = loadConfig(pyRoot);
    expect(cfg.spec.owners.counter).toBe("");
    expect(cfg.rootOwner.dir).toBe("");
    expect(cfg.rootOwner.lang).toBe("python");
    expect(cfg.rootOwner.faces.hypothesis).toBe(true);
    expect(cfg.rootOwner.faces.proptest).toBe(false);
    expect(cfg.rootOwner.drivers.counter.command).toBe("uv run python tests/drivers/counter.py");
    expect(ownerConfigFor(pyRoot, "")).toBe(cfg.rootOwner);
    expect(ownerConfigFor(pyRoot, ".")).toBe(cfg.rootOwner);
    expect(owner(pyRoot, "spec/counter/index.md")).toBeUndefined();
    expect(codeDirs(pyRoot)).toEqual([""]);

    const dupRoot = makeProject({
      "vibestack.json": JSON.stringify({
        spec: {
          owners: {
            a: { dir: ".", lang: "python" },
            b: { dir: "./", lang: "rust" },
          },
        },
      }),
    });
    expect(() => loadConfig(dupRoot)).toThrow(/assigns \. to more than one spec area/);
  });

  it("defaults faces.proptest to true for Rust and allows explicit override", () => {
    const root = makeProject({
      "vibestack.json": JSON.stringify({
        defaults: { lang: "rust" },
        spec: {
          owners: {
            core: { dir: "crates/core", lang: "rust" },
            noprop: { dir: "crates/noprop", lang: "rust", faces: { proptest: false } },
          },
        },
      }),
      "crates/core/Cargo.toml": '[package]\nname = "core"\n',
      "crates/noprop/Cargo.toml": '[package]\nname = "noprop"\n',
    });
    expect(loadConfig(root).rootOwner.faces.proptest).toBe(true);
    expect(ownerConfigFor(root, "crates/core").faces.proptest).toBe(true);
    expect(ownerConfigFor(root, "crates/noprop").faces.proptest).toBe(false);
  });
});

describe("codeDirs auxiliary owners and servedAt punctuation stripping", () => {
  it("discovers declared owners on disk even without matching spec/<area>/ folders", () => {
    const root = makeProject({
      "vibestack.json": JSON.stringify({
        defaults: { lang: "rust" },
        spec: {
          owners: {
            core: { dir: "crates/core", lang: "rust" },
            web: { dir: "apps/web", lang: "ts", runtime: "plain" },
            ios: { dir: "ios", lang: "swift" },
            android: { dir: "android", lang: "kotlin" },
            missing: { dir: "apps/not-created", lang: "ts" },
          },
        },
      }),
      "spec/core/index.md": "# Core\n",
      "crates/core/Cargo.toml": '[package]\nname = "core"\n',
      "apps/web/package.json": JSON.stringify({ name: "web" }),
      "ios/Package.swift": "// swift\n",
      "android/build.gradle.kts": "// gradle\n",
    });

    expect(codeDirs(root)).toEqual(["", "android/", "apps/web/", "crates/core/", "ios/"]);
  });

  it("strips trailing punctuation from uvicorn/axum log lines in servedAt", () => {
    expect(servedAt("INFO:     Uvicorn running on http://127.0.0.1:8000 (Press CTRL+C to quit)")).toBe("http://127.0.0.1:8000");
    expect(servedAt("Listening on http://127.0.0.1:3000.")).toBe("http://127.0.0.1:3000");
    expect(servedAt("Server ready (http://localhost:8080/console);")).toBe("http://localhost:8080/console");
    expect(servedAt("Serving [http://[::1]:4000/]")).toBe("http://[::1]:4000/");
  });
});

describe("single emitOwner pass, clean non-TS root gen/, held plumbing, ownerRoot, and multi-target", () => {
  it("keeps pure Rust/Python root gen/ free of TS/package.json while writing .spec-cache/oracle/", () => {
    const root = makeProject({
      "vibestack.json": JSON.stringify({
        defaults: { lang: "python" },
        spec: { owners: { web: { dir: "apps/web", lang: "ts", runtime: "plain" } } },
      }),
      "pyproject.toml": '[project]\nname = "app"\n',
      "apps/web/package.json": JSON.stringify({ name: "web", type: "module" }),
    });

    const staged = stagedCounterGen(root, [["gen/counter.qnt", "module counter {}\n"]]);

    publishGen(root, staged, false);

    expect(fs.existsSync(path.join(root, "gen/package.json"))).toBe(false);
    expect(fs.existsSync(path.join(root, "gen/counter.ts"))).toBe(false);
    expect(fs.existsSync(path.join(root, "gen/_machine.ts"))).toBe(false);
    expect(fs.existsSync(path.join(root, "gen/counter.qnt"))).toBe(true);

    const oracleDir = path.join(root, ".spec-cache/oracle");
    expect(fs.existsSync(path.join(oracleDir, "package.json"))).toBe(true);
    expect(fs.existsSync(path.join(oracleDir, "_machine.ts"))).toBe(true);
    expect(fs.existsSync(path.join(oracleDir, "counter.ts"))).toBe(true);
  });

  it("calls emitOwner once per target (no double emit in mirrorGen), plumbs held, and supports ownerRoot containment", async () => {
    const priorSwift = getTarget("swift");
    let emitCalls = 0;
    let capturedHeld: ReadonlyMap<string, Held> | undefined;
    const mockSwift: TargetBackend = {
      id: "swift",
      label: "Swift",
      mode: "native-core",
      extensions: [".swift"],
      manifestFiles: ["Package.swift"],
      lockFiles: [],
      ignoreDirs: [".build"],
      emitOwner(ctx: EmitContext) {
        emitCalls++;
        capturedHeld = ctx.held;
        return {
          files: [
            { path: "Counter.swift", content: "// gen file\n" },
            { path: "Sources/gen/ICounter.swift", content: "// ownerRoot file\n", ownerRoot: true },
          ],
        };
      },
      typecheck: () => Promise.resolve(undefined),
      fingerprint: () => Promise.resolve({ id: "swift", version: "6.0" }),
    };
    registerTarget(mockSwift);

    try {
      const root = makeProject({
        "vibestack.json": JSON.stringify({
          spec: {
            owners: {
              mobile: { dir: "ios", lang: "swift", targets: ["swift", "ts"] },
            },
          },
        }),
        "spec/mobile/counter.md": "# Counter\n",
        "ios/Package.swift": "// swift\n",
        "ios/package.json": JSON.stringify({ name: "ios-bridge", type: "module" }),
      });

      const makeStubSpecAndModel = (name: string, file: string, tsCode: string) => ({
        spec: { name, file, imports: [], kinds: [], instances: [], rules: [], stories: [], qnt: "", held: "", tangled: "", builtins: [] } as unknown as Spec,
        model: { name, source: file, ts: tsCode, transitions: [], exports: { types: [], values: [] } } as unknown as Model,
      });
      const { spec, model } = makeStubSpecAndModel("counter", "spec/mobile/counter.md", "export const initial = { count: 0 };\n");
      const models = new Map<string, Model>([["counter", model]]);
      const heldEntry = { spec, reflect: "", ts: [], evaluated: [] } as unknown as Held;
      const heldMap = new Map<string, Held>([["counter", heldEntry]]);

      const staged = stagedCounterGen(root);
      staged.set(path.join(root, "gen/counter.ts"), model.ts);
      publishGen(root, staged, false);
      mirrorGen(root, [spec], undefined, staged, models);
      expect(emitCalls).toBe(0);

      await emitTargetOwners(root, [spec], models, undefined, heldMap);
      expect(emitCalls).toBe(1);
      expect(capturedHeld?.get("counter")).toBe(heldEntry);
      expect(fs.existsSync(path.join(root, "ios/gen/Counter.swift"))).toBe(true);
      expect(fs.existsSync(path.join(root, "ios/gen/counter.ts"))).toBe(true);
      expect(fs.existsSync(path.join(root, "ios/Sources/gen/ICounter.swift"))).toBe(true);

      const escapeSwift: TargetBackend = {
        ...mockSwift,
        emitOwner: () => ({
          files: [{ path: "../escape.swift", content: "bad", ownerRoot: true }],
        }),
      };
      registerTarget(escapeSwift);
      await expect(emitTargetOwners(root, [spec], models)).rejects.toThrow(/unsafe path/);
    } finally {
      if (priorSwift) registerTarget(priorSwift);
      else unregisterTarget("swift");
    }
  });
});

describe("GEN_MANIFEST_VERSION fast-path cache hit, memoized tool probes, and fileDigest fingerprinting", () => {
  it("hits gen-manifest.json on version 3 in regenerate without invoking Quint", () => {
    expect(GEN_MANIFEST_VERSION).toBe(3);
    expect(CHECK_MANIFEST_VERSION).toBe(3);

    const root = makeProject({
      "package.json": JSON.stringify({ name: "fast-gen-hit", type: "module" }),
      "spec/index.md": "# Fast\n",
      "gen/index.ts": "// cached marker\nexport const x = 1;\n",
    });

    const before = genManifestInputs(root);
    expect(before).toBeDefined();
    if (!before) return;
    writeGenManifest(root, before.key, Date.now() + 1_000);

    const manifestFile = path.join(root, ".spec-cache/gen-manifest.json");
    expect(fs.existsSync(manifestFile)).toBe(true);
    const saved = JSON.parse(fs.readFileSync(manifestFile, "utf8")) as { version: number; key: string };
    expect(saved.version).toBe(GEN_MANIFEST_VERSION);

    const pipelineUrl = pathToFileURL(path.resolve(import.meta.dirname, "../../pipeline.ts")).href;
    const stdout = execFileSync(
      process.execPath,
      ["--input-type=module", "-e", `import { regenerate } from ${JSON.stringify(pipelineUrl)}; const res = await regenerate(${JSON.stringify(root)}); console.log(JSON.stringify(res));`],
      { encoding: "utf8" },
    );
    expect(JSON.parse(stdout.trim())).toEqual([]);
    expect(fs.readFileSync(path.join(root, "gen/index.ts"), "utf8")).toContain("// cached marker");
  });

  it("memoizes probeToolVersion subprocesses and uses cached fileDigest in computeOwnerFingerprint", async () => {
    const root = makeProject({
      "counter.txt": "0",
      "src/app.py": "def run() -> int:\n    return 1\n",
    });
    const probeScript = path.join(root, "probe.mjs");
    const counterPath = path.join(root, "counter.txt");
    fs.writeFileSync(
      probeScript,
      `import fs from "node:fs";
const n = Number(fs.readFileSync(${JSON.stringify(counterPath)}, "utf8")) + 1;
fs.writeFileSync(${JSON.stringify(counterPath)}, String(n));
console.log("tool 1.2.3");
`,
    );

    const [v1, v2] = await Promise.all([
      probeToolVersion(process.execPath, [probeScript], root),
      probeToolVersion(process.execPath, [probeScript], root),
    ]);
    const v3 = await probeToolVersion(process.execPath, [probeScript], root);

    expect(v1).toBe("tool 1.2.3");
    expect(v2).toBe("tool 1.2.3");
    expect(v3).toBe("tool 1.2.3");
    expect(fs.readFileSync(counterPath, "utf8")).toBe("1");

    const pyFile = path.join(root, "src/app.py");
    const fp1 = computeOwnerFingerprint(root, [pyFile], "python-v1", "tests", "normal");
    const fp2 = computeOwnerFingerprint(root, [pyFile], "python-v1", "tests", "normal");
    expect(fp1).toBeDefined();
    expect(fp1).toBe(fp2);

    fs.writeFileSync(pyFile, "def run() -> int:\n    return 2\n");
    const fp3 = computeOwnerFingerprint(root, [pyFile], "python-v1", "tests", "normal");
    expect(fp3).not.toBe(fp1);
  });
});

describe("non-Node explore config and launch plan + parameterized nextStep", () => {
  it("parses explore config, auto-enables explore on non-TS owners, and builds a non-Node launch plan", () => {
    const root = makeProject({
      "vibestack.json": JSON.stringify({
        defaults: { lang: "python" },
        explore: {
          command: "uv run uvicorn app:app --host 127.0.0.1 --port 8000",
          url: "http://127.0.0.1:8000",
          page: "static/index.html",
          spec: "tests/bombadil.ts",
          readyPath: "/health",
        },
        spec: {
          owners: {
            game: {
              dir: "crates/game",
              lang: "rust",
              stages: { explore: "auto" },
            },
          },
        },
        studio: {
          dev: "cargo run --bin server",
        },
      }),
      "pyproject.toml": '[project]\nname = "mini-llm"\n',
      "static/index.html": "<!doctype html><title>LLM</title>\n",
      "tests/bombadil.ts": "export const ok = true;\n",
      "crates/game/Cargo.toml": '[package]\nname = "game"\n',
      "crates/game/static/index.html": "<!doctype html><title>Game</title>\n",
      "crates/game/test/bombadil.ts": "export const ok = true;\n",
    });

    const cfg = loadConfig(root);
    expect(cfg.rootOwner.stages.explore).toBe("auto");
    expect(cfg.rootOwner.explore).toEqual({
      command: "uv run uvicorn app:app --host 127.0.0.1 --port 8000",
      url: "http://127.0.0.1:8000",
      page: "static/index.html",
      spec: "tests/bombadil.ts",
      readyPath: "/health",
    });

    const pyPlan = resolveExplorePlan(root, root);
    expect(pyPlan).toBeDefined();
    expect(pyPlan?.isTsLike).toBe(false);
    expect(pyPlan?.command).toBe("uv run uvicorn app:app --host 127.0.0.1 --port 8000");
    expect(pyPlan?.url).toBe("http://127.0.0.1:8000");
    expect(pyPlan?.page).toBe("static/index.html");
    expect(pyPlan?.specFile).toBe("tests/bombadil.ts");
    expect(pyPlan?.readyPath).toBe("/health");

    const rustPlan = resolveExplorePlan(path.join(root, "crates/game"), root);
    expect(rustPlan).toBeDefined();
    expect(rustPlan?.isTsLike).toBe(false);
    expect(rustPlan?.command).toBe("cargo run --bin server");
    expect(rustPlan?.page).toBe("static/index.html");
    expect(rustPlan?.specFile).toBe("test/bombadil.ts");
  });

  it("parameterizes nextStep messages for non-Node repos", () => {
    const replayFailure = [{ ok: false, stage: "replay" as const, summary: "mismatch", detail: "", where: "spec/index.md" }];
    const msg = nextStep(replayFailure, {
      signOff: false,
      checkCmd: "vibestack check",
      acceptCmd: "vibestack accept",
      targetLabel: "generated Rust code",
    });
    expect(msg).toContain("generated Rust code");
    expect(msg).toContain("`vibestack check`");
    expect(msg).not.toContain("pnpm check");
  });
});

describe("mirrorGen preservation, Cargo workspace packageCode, explore exclusions, and direct cargo resolution", () => {
  it("preserves unchanged non-TS root gen/ files across mirrorGen + emitTargetOwners and writes stable check manifests", async () => {
    const priorRust = (await loadTarget("rust"))!;
    let emitVersion = 1;
    const mockRust: TargetBackend = {
      ...(priorRust!),
      emitOwner() {
        const files = [
          { path: "Cargo.toml", content: '[package]\nname = "demo_gen"\nversion = "0.1.0"\n' },
          { path: "src/lib.rs", content: `pub const V: u32 = ${emitVersion};\n` },
        ];
        if (emitVersion === 1) {
          files.push({ path: "src/orphan.rs", content: "pub fn old() {}\n" });
        }
        return { files };
      },
    };
    registerTarget(mockRust);
    try {
      const root = makeProject({
        "vibestack.json": JSON.stringify({ defaults: { lang: "rust" } }),
        "Cargo.toml": '[workspace]\nmembers = ["gen", "crates/app"]\n',
        "spec/index.md": "# Game\n",
        "crates/app/Cargo.toml": '[package]\nname = "app"\n',
        "crates/app/src/lib.rs": "pub fn run() {}\n",
      });
      const spec = { name: "game", file: "spec/index.md", imports: [], kinds: [], instances: [], rules: [], stories: [], qnt: "", held: "", tangled: "", builtins: [] } as unknown as Spec;
      const model = { name: "game", source: "spec/index.md", ts: "export const initial = { n: 0 };\n", transitions: [], exports: { types: [], values: [] } } as unknown as Model;
      const models = new Map<string, Model>([["game", model]]);
      const staged = stagedCounterGen(root, [["gen/game.qnt", "module game {}\n"]]);

      publishGen(root, staged, false);
      mirrorGen(root, [spec], undefined, staged, models);
      await emitTargetOwners(root, [spec], models);

      const cargoPath = path.join(root, "gen/Cargo.toml");
      const libPath = path.join(root, "gen/src/lib.rs");
      const orphanPath = path.join(root, "gen/src/orphan.rs");
      expect(fs.existsSync(cargoPath)).toBe(true);
      expect(fs.existsSync(orphanPath)).toBe(true);
      const stat1Cargo = fs.statSync(cargoPath, { bigint: true });
      const stat1Lib = fs.statSync(libPath, { bigint: true });

      const checkStartedAtMs = Date.now();
      publishGen(root, staged, false);
      mirrorGen(root, [spec], undefined, staged, models);
      expect(fs.existsSync(cargoPath)).toBe(true);
      const wrote2 = await emitTargetOwners(root, [spec], models);
      expect(wrote2).toEqual([]);
      expect(fs.statSync(cargoPath, { bigint: true }).ino).toBe(stat1Cargo.ino);
      expect(fs.statSync(libPath, { bigint: true }).ino).toBe(stat1Lib.ino);

      const cfg = loadConfig(root);
      const pastSourceMs = checkStartedAtMs + 5_000;
      fs.writeFileSync(libPath, `pub const V: u32 = ${emitVersion};\n`);
      writeCheckManifest(
        root,
        [""],
        cfg.spec,
        [],
        [{ ok: true, stage: "model", summary: "ok", detail: "" }],
        "done",
        pastSourceMs - 6_000 < Date.now() ? Date.now() + 1_000 : pastSourceMs,
        [],
        false,
      );
      const manifestPath = path.join(root, ".spec-cache/check-manifest.json");
      expect(fs.existsSync(manifestPath)).toBe(true);
      const saved = JSON.parse(fs.readFileSync(manifestPath, "utf8")) as { toolStamps: [string, string][] };
      expect(saved.toolStamps.some(([k]) => k === "dir:targets")).toBe(true);
      expect(saved.toolStamps.some(([k]) => k === "dir:qa")).toBe(true);
      expect(saved.toolStamps.some(([k]) => k === "dir:emulate")).toBe(true);
      expect(saved.toolStamps.some(([k]) => k === "dir:proof")).toBe(true);
      expect(saved.toolStamps.some(([k]) => k.startsWith("targets/rust."))).toBe(true);
      expect(saved.toolStamps.some(([k]) => k.startsWith("targets/python."))).toBe(false);
      expect(saved.toolStamps.some(([k]) => k.startsWith("targets/solidity."))).toBe(false);

      emitVersion = 2;
      publishGen(root, staged, false);
      mirrorGen(root, [spec], undefined, staged, models);
      await emitTargetOwners(root, [spec], models);
      expect(fs.existsSync(orphanPath)).toBe(false);
      expect(fs.readFileSync(libPath, "utf8")).toContain("V: u32 = 2");
    } finally {
      if (priorRust) registerTarget(priorRust);
    }
  });

  it("walks Cargo workspace member crates in packageCode while skipping unrelated nested packages", () => {
    const root = makeProject({
      "Cargo.toml": '[workspace]\nmembers = ["gen", "crates/vaultbound", "tools/*"]\nexclude = ["crates/ignored"]\n',
      "crates/vaultbound/Cargo.toml": '[package]\nname = "vaultbound"\n',
      "crates/vaultbound/src/lib.rs": "pub fn play() {}\n",
      "crates/vaultbound/tests/gameplay.rs": "fn test_play() {}\n",
      "tools/cli/Cargo.toml": '[package]\nname = "cli"\n',
      "tools/cli/src/main.rs": "fn main() {}\n",
      "crates/ignored/Cargo.toml": '[package]\nname = "ignored"\n',
      "crates/ignored/src/lib.rs": "pub fn skip_me() {}\n",
      "unrelated-web/package.json": JSON.stringify({ name: "unrelated" }),
      "unrelated-web/src/index.ts": "export const x = 1;\n",
      "gen/src/lib.rs": "pub fn generated() {}\n",
    });

    const files = packageCode(root);
    expect(files).toContain("crates/vaultbound/src/lib.rs");
    expect(files).toContain("crates/vaultbound/tests/gameplay.rs");
    expect(files).toContain("tools/cli/src/main.rs");
    expect(files.some((f) => f.startsWith("crates/ignored/"))).toBe(false);
    expect(files.some((f) => f.startsWith("unrelated-web/"))).toBe(false);
    expect(files.some((f) => f.startsWith("gen/"))).toBe(false);
  });

  it("persists probeToolVersion on disk keyed by binary stat across clearToolVersionCache", async () => {
    const root = makeProject({
      "vibestack.json": JSON.stringify({ defaults: { lang: "python" } }),
      "counter.txt": "0",
    });
    const probeScript = path.join(root, "probe.mjs");
    const counterPath = path.join(root, "counter.txt");
    fs.writeFileSync(
      probeScript,
      `import fs from "node:fs";
const n = Number(fs.readFileSync(${JSON.stringify(counterPath)}, "utf8")) + 1;
fs.writeFileSync(${JSON.stringify(counterPath)}, String(n));
console.log("pyright 1.1.400");
`,
    );

    const first = await probeToolVersion(process.execPath, [probeScript], root);
    expect(first).toBe("pyright 1.1.400");
    expect(fs.readFileSync(counterPath, "utf8")).toBe("1");
    expect(fs.existsSync(path.join(root, ".spec-cache/tool-versions.json"))).toBe(true);

    clearToolVersionCache();
    const second = await probeToolVersion(process.execPath, [probeScript], root);
    expect(second).toBe("pyright 1.1.400");
    expect(fs.readFileSync(counterPath, "utf8")).toBe("1");
  });

  it("excludes Rust/Python tests and drivers from nonTsExploreInputs while tracking app sources and bombadil spec", () => {
    expect(isExploreExcludedPath("crates/vaultbound/tests/gameplay.rs")).toBe(true);
    expect(isExploreExcludedPath("tests/integration.rs")).toBe(true);
    expect(isExploreExcludedPath("crates/vaultbound/src/bin/driver.rs")).toBe(true);
    expect(isExploreExcludedPath("tests/test_engine.py")).toBe(true);
    expect(isExploreExcludedPath("tests/drivers/model.py")).toBe(true);
    expect(isExploreExcludedPath("src/foo.test.ts")).toBe(true);
    expect(isExploreExcludedPath("crates/vaultbound/src/server.rs")).toBe(false);
    expect(isExploreExcludedPath("src/mini_llm/server.py")).toBe(false);

    const root = makeProject({
      "vibestack.json": JSON.stringify({
        defaults: { lang: "rust" },
        explore: { command: "cargo run --quiet -p app --bin app -- serve", page: "static/index.html", spec: "tests/bombadil.ts" },
      }),
      "Cargo.toml": '[workspace]\nmembers = ["crates/app"]\n',
      "crates/app/Cargo.toml": '[package]\nname = "app"\n',
      "crates/app/src/server.rs": "pub fn serve() {}\n",
      "crates/app/src/bin/driver.rs": "fn main() {}\n",
      "crates/app/tests/gameplay.rs": "fn test_one() {}\n",
      "static/index.html": "<!doctype html><title>App</title>\n",
      "tests/bombadil.ts": "export const ok = true;\n",
    });

    const plan = resolveExplorePlan(root, root)!;
    const fp1 = nonTsExploreInputs(root, plan, "normal");
    expect(fp1).toBeDefined();

    fs.writeFileSync(path.join(root, "crates/app/tests/gameplay.rs"), "fn test_one() { assert!(true); }\n");
    fs.writeFileSync(path.join(root, "crates/app/src/bin/driver.rs"), "fn main() { println!(\"hi\"); }\n");
    expect(nonTsExploreInputs(root, plan, "normal")).toBe(fp1);

    fs.writeFileSync(path.join(root, "crates/app/src/server.rs"), "pub fn serve() { let _ = 1; }\n");
    const fp2 = nonTsExploreInputs(root, plan, "normal");
    expect(fp2).not.toBe(fp1);

    fs.writeFileSync(path.join(root, "tests/bombadil.ts"), "export const ok = false;\n");
    expect(nonTsExploreInputs(root, plan, "normal")).not.toBe(fp2);
  });

  it("parses cargo run --bin commands and resolves CARGO_TARGET_DIR binary paths cleanly", () => {
    const parsed = parseCargoRunCommand("cargo run --quiet -p vaultbound --bin driver -- --port 0");
    expect(parsed).toEqual({
      binName: "driver",
      buildArgs: ["-p", "vaultbound", "--bin", "driver"],
      binArgs: ["--port", "0"],
      release: false,
    });
    expect(parseCargoRunCommand("cargo run --example demo")).toBeUndefined();
    expect(parseCargoRunCommand("cargo run --bin app && echo hi")).toBeUndefined();
    expect(parseCargoRunCommand('cargo run --bin driver -- --name "" --port 0')?.binArgs).toEqual(["--name", "", "--port", "0"]);
    expect(parseCargoRunCommand("cargo run --bin driver -- --name ''")?.binArgs).toEqual(["--name", ""]);
    if (process.platform !== "win32") {
      expect(parseCargoRunCommand("cargo run --bin driver -- --label a\\ b")?.binArgs).toEqual(["--label", "a b"]);
      expect(parseCargoRunCommand('cargo run --bin driver -- --name "a\\nb"')?.binArgs).toEqual(["--name", "a\\nb"]);
      expect(parseCargoRunCommand('cargo run --bin driver -- --config "*.toml"')?.binArgs).toEqual(["--config", "*.toml"]);
      expect(parseCargoRunCommand("cargo run --bin driver -- --config *.toml")).toBeUndefined();
      expect(parseCargoRunCommand("cargo run --bin driver -- --name []a]")).toBeUndefined();
      expect(parseCargoRunCommand("cargo run --bin driver -- FOO=~/data")).toBeUndefined();
      expect(parseCargoRunCommand("cargo run --bin driver -- FOO=bar:~/data")).toBeUndefined();
      expect(parseCargoRunCommand("cargo run --bin driver -- --home=~/data")?.binArgs).toEqual(["--home=~/data"]);
      expect(parseCargoRunCommand("cargo run --bin driver -- --home ~/data")).toBeUndefined();
      expect(parseCargoRunCommand("cargo run --bin driver -- --name {a,b}")).toBeUndefined();
      expect(parseCargoRunCommand("cargo run --bin driver -- --name value # comment")).toBeUndefined();
    }

    const root = makeProject({
      "Cargo.toml": '[workspace]\nmembers = ["crates/app"]\n',
    });
    const ext = process.platform === "win32" ? ".exe" : "";
    expect(resolveCargoTargetExecutable(parsed!, root, {})).toBe(path.join(root, "target", "debug", `driver${ext}`));
    expect(resolveCargoTargetExecutable(parsed!, root, { CARGO_TARGET_DIR: "custom-target" })).toBe(
      path.join(root, "custom-target", "debug", `driver${ext}`),
    );
  });

  it("keeps an empty cargo run argument in the direct command", async () => {
    if (process.platform === "win32") return;
    const root = makeProject({
      "Cargo.toml": '[workspace]\nmembers = ["crates/app"]\n',
      "target/debug/driver": "",
      "bin/cargo": "#!/bin/sh\nexit 0\n",
    });
    fs.chmodSync(path.join(root, "bin/cargo"), 0o755);
    const priorPath = process.env.PATH;
    process.env.PATH = `${path.join(root, "bin")}${path.delimiter}${priorPath ?? ""}`;
    try {
      expect(await resolveDirectCargoCommand('cargo run --bin driver -- --name "" --label a\\ b', root)).toBe(
        `${path.join(root, "target/debug/driver")} --name '' --label 'a b'`,
      );
    } finally {
      process.env.PATH = priorPath;
    }
  });

  it("accepts ty, basedpyright, mypy, and stages.format in config and executes testCommand, verifyCommand, and --nightly mode", async () => {
    const root = makeProject({
      "vibestack.json": JSON.stringify({
        defaults: { lang: "python" },
        stages: { types: "ty", format: "skip" },
        spec: {
          owners: {
            ios: {
              dir: "ios",
              lang: "swift",
              stages: { tests: "custom", verify: "custom" },
              testCommand: `${JSON.stringify(process.execPath)} -e "process.exit(0)"`,
              verifyCommand: `${JSON.stringify(process.execPath)} -e "if (process.env.VIBESTACK_NIGHTLY !== '1') process.exit(2)"`,
            },
          },
        },
      }),
      "pyproject.toml": '[project]\nname = "demo"\n',
      "ios/Package.swift": "// swift\n",
      "ios/Sources/App.swift": "let x = 1\n",
    });

    const cfg = loadConfig(root);
    expect(cfg.rootOwner.stages.types).toBe("ty");
    expect(cfg.rootOwner.stages.format).toBe("skip");
    const iosCfg = ownerConfigFor(root, "ios/");
    expect(iosCfg.stages.tests).toBe("custom");
    expect(iosCfg.stages.verify).toBe("custom");

    const ownerConfigs = new Map([["ios/", iosCfg]]);
    const memory = { root, fresh: true, used: new Set<string>() };
    const testResults: { ok: boolean; stage: string; summary: string }[] = [];
    await runOwnerTestsStages({
      root,
      config: cfg,
      dirs: ["ios/"],
      ownerConfigs,
      specs: [],
      memory,
      mode: "normal",
      manifestExtraFiles: new Set(),
      onCitations: () => {},
      within: (_d, r) => r,
      toResult: ([ok, stage, summary, detail = "", where]) => ({ ok, stage, summary, detail, ...(where ? { where } : {}) }),
      report: (r) => testResults.push(r),
      skip: () => {},
    });
    expect(testResults.some((r) => r.stage === "tests" && r.ok)).toBe(true);

    const collectVerify = async (mode: "normal" | "nightly") => {
      const results: { ok: boolean; stage: string; summary: string }[] = [];
      await runOwnerVerifyStages(root, ["ios/"], ownerConfigs, [], new Map(), memory, (_d, r) => r, (r) => results.push(r), new Set(), mode);
      return results;
    };
    expect((await collectVerify("normal")).some((r) => r.stage === "proof" && !r.ok)).toBe(true);
    expect((await collectVerify("nightly")).some((r) => r.stage === "proof" && r.ok)).toBe(true);

    const priorSwift = getTarget("swift");
    let seenMode: string | undefined;
    let seenEnv: string | undefined;
    registerTarget({
      id: "swift",
      label: "Swift",
      mode: "contract-conformance",
      extensions: [".swift"],
      manifestFiles: ["Package.swift"],
      lockFiles: [],
      ignoreDirs: [".build"],
      emitOwner: () => ({ files: [] }),
      typecheck: () => Promise.resolve(undefined),
      fingerprint: () => Promise.resolve({ id: "swift", version: "6.0" }),
      verify: (req: VerifyRequest & { mode?: string }) => {
        seenMode = req.mode;
        seenEnv = process.env.VIBESTACK_NIGHTLY;
        return Promise.resolve({ ok: true, summary: "verified", cacheable: true });
      },
    });
    try {
      const backendOwner = new Map([["ios/", { ...iosCfg, stages: { ...iosCfg.stages, verify: "kani" as const } }]]);
      await runOwnerVerifyStages(root, ["ios/"], backendOwner, [], new Map(), memory, (_d, r) => r, () => {}, new Set(), "nightly");
      expect(seenMode).toBe("nightly");
      expect(seenEnv).toBe("1");
      expect(process.env.VIBESTACK_NIGHTLY).toBeUndefined();
    } finally {
      if (priorSwift) registerTarget(priorSwift);
      else unregisterTarget("swift");
    }
  });

  it("supports stages.audit, slither/aderyn/audit verify modes, swift/kotlin defaults, and gen-fast swift/kotlin stamps", () => {
    const root = makeProject({
      "vibestack.json": JSON.stringify({
        spec: {
          owners: {
            ios: { dir: "ios", lang: "swift" },
            android: { dir: "android", lang: "kotlin" },
            vault: { dir: "contracts", lang: "solidity", stages: { verify: "slither", audit: "skip" } },
            prog: { dir: "programs/vault", lang: "solana", stages: { verify: "audit", audit: "auto" } },
          },
        },
      }),
      "spec/index.md": "# Multi\n",
      "ios/Package.swift": "// swift\n",
      "ios/Sources/App.swift": "public let x = 1\n",
      "android/build.gradle.kts": "// gradle\n",
      "android/src/App.kt": "val x = 1\n",
      "contracts/foundry.toml": "[profile.default]\n",
      "programs/vault/Anchor.toml": "[programs.localnet]\n",
    });

    const cfg = loadConfig(root);
    expect(ownerConfigFor(root, "ios/").stages.types).toBe("swift");
    expect(ownerConfigFor(root, "ios/").stages.tests).toBe("swift");
    expect(ownerConfigFor(root, "android/").stages.types).toBe("gradle");
    expect(ownerConfigFor(root, "android/").stages.tests).toBe("gradle");
    expect(ownerConfigFor(root, "contracts/").stages.verify).toBe("slither");
    expect(ownerConfigFor(root, "contracts/").stages.audit).toBe("skip");
    expect(ownerConfigFor(root, "programs/vault/").stages.verify).toBe("audit");
    expect(ownerConfigFor(root, "programs/vault/").stages.audit).toBe("auto");
    expect(ownerConfigFor(root, "programs/vault/").faces.proptest).toBe(true);

    const pastMs = Date.now() + 60_000;
    const inputs = genManifestInputs(root);
    expect(inputs).toBeDefined();
    writeCheckManifest(root, inputs!.dirs, cfg.spec, [], [{ ok: true, stage: "model", summary: "ok", detail: "" }], "all green", pastMs, [], false);
    const saved = JSON.parse(fs.readFileSync(path.join(root, ".spec-cache/check-manifest.json"), "utf8")) as {
      toolchainStamps: [string, string][];
    };
    expect(saved.toolchainStamps.some(([k]) => k.startsWith("target:swift:ios:"))).toBe(true);
    expect(saved.toolchainStamps.some(([k]) => k.startsWith("target:kotlin:android:"))).toBe(true);
  });

  it("parses check --only, filters stages/owners without mutating spec/lock.json, and threads frozen into backends", async () => {
    expect(parseCheckArgs(["--only", "types,tests", "--json", "--frozen"])).toEqual({
      dir: undefined,
      json: true,
      nightly: false,
      frozen: true,
      timings: false,
      skipTests: false,
      only: ["types", "tests"],
    });
    expect(parseCheckArgs(["--only=types", "--only", "counter", "--skip-tests", "proj"])).toEqual({
      dir: "proj",
      json: false,
      nightly: false,
      frozen: false,
      timings: false,
      skipTests: true,
      only: ["types", "counter"],
    });
    expect(() => parseCheckArgs(["--only"])).toThrow(/requires a comma-separated list/);
    expect(() => parseCheckArgs(["--only", "types,"])).toThrow(/empty target/);

    const priorSwift = getTarget("swift");
    let seenTypeFrozen: boolean | undefined;
    let seenTestFrozen: boolean | undefined;
    let typeCalls = 0;
    let testCalls = 0;
    registerTarget({
      id: "swift",
      label: "Swift",
      mode: "native-core",
      extensions: [".swift"],
      manifestFiles: ["Package.swift"],
      lockFiles: [],
      ignoreDirs: [".build"],
      emitOwner: () => ({ files: [] }),
      typecheck: (req) => {
        typeCalls++;
        seenTypeFrozen = req.frozen;
        return Promise.resolve({ ok: true, summary: "swift types ok", cacheable: true });
      },
      runTests: (req) => {
        testCalls++;
        seenTestFrozen = req.frozen;
        return Promise.resolve({ ok: true, summary: "swift tests ok", cacheable: true });
      },
      fingerprint: () => Promise.resolve({ id: "swift", version: "6.0" }),
    });
    try {
      const root = makeProject({
        "vibestack.json": JSON.stringify({
          defaults: { lang: "swift" },
          spec: { owners: { app: { dir: ".", lang: "swift" } } },
        }),
        "Package.swift": "// swift\n",
        "spec/index.md": [
          "# Tally",
          "",
          "## Story: Count",
          "",
          "> As a user, I want to count.",
          "",
          "### Starts at zero",
          "",
          "```quint",
          "type S = { n: int }",
          "pure val initial: S = { n: 0 }",
          "pure def canInc(s: S): bool = s.n < 5",
          "pure def inc(s: S): S = { n: s.n + 1 }",
          "pure def alwaysNonNeg(s: S): bool = s.n >= 0",
          "```",
          "",
        ].join("\n"),
      });

      const unknownRes = await check(root, false, undefined, "normal", { only: ["notastage"] });
      expect(unknownRes.ok).toBe(false);
      expect(unknownRes.results[0]?.summary).toContain('unknown --only target "notastage"');

      const typesOnly = await check(root, "frozen", undefined, "normal", { only: ["types"] });
      expect(typesOnly.ok).toBe(true);
      expect(typeCalls).toBe(1);
      expect(testCalls).toBe(0);
      expect(seenTypeFrozen).toBe(true);
      expect(typesOnly.results.some((r) => r.stage === "types" && r.ok)).toBe(true);
      expect(typesOnly.results.some((r) => r.stage === "skipped" && r.summary.includes("filtered by --only"))).toBe(true);
      expect(fs.existsSync(path.join(root, "spec/lock.json"))).toBe(false);
      expect(fs.existsSync(path.join(root, ".spec-cache/check-manifest.json"))).toBe(false);

      const testsOnly = await check(root, "frozen", undefined, "normal", { only: ["tests"] });
      expect(testsOnly.ok).toBe(true);
      expect(typeCalls).toBe(1);
      expect(testCalls).toBe(1);
      expect(seenTestFrozen).toBe(true);
      expect(fs.existsSync(path.join(root, "spec/lock.json"))).toBe(false);
    } finally {
      if (priorSwift) registerTarget(priorSwift);
      else unregisterTarget("swift");
    }
  });

  it("handles nested local imports and index.md resolution in copyLocalImports and mutateSpec", async () => {
    const root = makeProject({
      "spec/shared/index.md": [
        "# Shared",
        "",
        "## Story: Limits",
        "",
        "> Shared limit.",
        "",
        "### Max is 3",
        "",
        "```quint",
        "pure val MAX = 3",
        "```",
        "",
      ].join("\n"),
      "spec/counter/index.md": [
        "# Counter",
        "",
        "## Story: Count",
        "",
        "> Keep count bounded.",
        "",
        "### Bounded increment",
        "",
        "```quint",
        'import shared as Shared from "../shared"',
        "type S = { n: int }",
        "pure val initial: S = { n: 0 }",
        "pure def canInc(s: S, delta: int): bool = delta > 0 and s.n + delta <= Shared::MAX",
        "pure def inc(s: S, delta: int): S = { n: s.n + delta }",
        "pure def alwaysBounded(s: S): bool = s.n >= 0 and s.n <= Shared::MAX",
        "```",
        "",
      ].join("\n"),
    });

    const scratch = temps.makeTempDir("vs-copy-imports-");
    const scratchSpec = path.join(scratch, "spec");
    const destCounterDir = path.join(scratchSpec, "counter");
    fs.mkdirSync(destCounterDir, { recursive: true });
    const counterText = fs.readFileSync(path.join(root, "spec/counter/index.md"), "utf8");
    copyLocalImports(counterText, path.join(root, "spec/counter"), destCounterDir, new Set(), scratchSpec);
    expect(fs.existsSync(path.join(scratchSpec, "shared/index.md"))).toBe(true);

    const mutated = await mutateSpec("spec/counter/index.md", { cwd: root, samples: 200, steps: 8, checkInvariants: false });
    expect(mutated.total).toBe(2);
    expect(mutated.killed).toBe(2);
    expect(mutated.survived).toBe(0);
  });

  it("refuses a local import collision instead of comparing against the wrong helper", () => {
    const root = makeProject({
      "spec/a/helper.md": "# Helper A\n",
      "spec/b/helper.md": "# Helper B\n",
    });
    const scratch = temps.makeTempDir("vs-copy-collision-");
    const destDir = path.join(scratch, "spec");
    fs.mkdirSync(destDir, { recursive: true });
    const text = 'import helper.* from "./helper"\n';
    copyLocalImports(text, path.join(root, "spec/a"), destDir, new Set(), destDir);
    expect(() => copyLocalImports(text, path.join(root, "spec/b"), destDir, new Set(), destDir)).toThrow(
      /local import collision/u,
    );
    expect(fs.readFileSync(path.join(destDir, "helper.md"), "utf8")).toBe("# Helper A\n");
  });
});

describe("runtime lazy-loading, manifest scoping, and zero-oracle TS debloat", () => {
  function traceLoadedModules(entryPath: string): string[] {
    const script = [
      'import module from "node:module";',
      "const urls = [];",
      "module.registerHooks({ resolve(specifier, ctx, next) { const r = next(specifier, ctx); urls.push(r.url); return r; } });",
      `await import(${JSON.stringify(pathToFileURL(entryPath).href)});`,
      "console.log(JSON.stringify(urls));",
    ].join(" ");
    const out = execFileSync(process.execPath, ["--input-type=module", "-e", script], {
      encoding: "utf8",
      env: { ...process.env, NODE_COMPILE_CACHE: "" },
    }).trim();
    return JSON.parse(out.split("\n").at(-1)!) as string[];
  }

  const pkgDir = path.resolve(import.meta.dirname, "../../..");
  const entryFor = (relBase: string) => {
    const distPath = path.join(pkgDir, "dist", `${relBase}.js`);
    return fs.existsSync(distPath) ? distPath : path.join(pkgDir, "src", `${relBase}.ts`);
  };

  it("imports gen-fast without loading polyglot target backends, emitters, or typescript", () => {
    const loaded = traceLoadedModules(entryFor("gen-fast"));
    for (const forbidden of [
      "/targets/rust.", "/targets/python.", "/targets/solidity.", "/targets/solana.",
      "/targets/swift.", "/targets/kotlin.", "/gen/rust.", "/gen/python.",
      "/gen/solidity.", "/gen/solana.", "/lint-polyglot.", "/typescript/",
    ]) {
      expect(loaded.some((u) => u.includes(forbidden)), `unexpectedly loaded ${forbidden}`).toBe(false);
    }
  });

  it("imports targets/index without loading any target backend or emitter", () => {
    const loaded = traceLoadedModules(entryFor("targets/index"));
    for (const forbidden of [
      "/targets/ts.", "/targets/rust.", "/targets/python.", "/targets/solidity.",
      "/targets/solana.", "/targets/swift.", "/targets/kotlin.", "/gen/",
      "/lint-polyglot.", "/typescript/",
    ]) {
      expect(loaded.some((u) => u.includes(forbidden)), `unexpectedly loaded ${forbidden}`).toBe(false);
    }
  });

  it("keeps package.json first in OWNER_MANIFEST_FILES and skips .spec-cache/oracle/ on pure TS projects", () => {
    expect(OWNER_MANIFEST_FILES[0]).toBe("package.json");

    const root = makeProject({
      "package.json": JSON.stringify({ name: "pure-ts-app", type: "module" }),
      "vibestack.json": JSON.stringify({ mode: "typescript" }),
    });
    const staleOracle = path.join(root, ".spec-cache", "oracle");
    fs.mkdirSync(staleOracle, { recursive: true });
    fs.writeFileSync(path.join(staleOracle, "stale.ts"), "export const old = 1;\n");

    const staged = stagedCounterGen(root);
    publishGen(root, staged, false);

    expect(fs.existsSync(path.join(root, "gen/counter.ts"))).toBe(true);
    expect(fs.existsSync(staleOracle)).toBe(false);
  });

  it("scopes pure-TS check manifests away from polyglot tools and Chromium/Bombadil on backend-only projects", () => {
    const root = makeProject({
      "package.json": JSON.stringify({ name: "backend-only-ts", type: "module" }),
      "vibestack.json": JSON.stringify({ mode: "typescript" }),
      "spec/index.md": "# Backend\n",
      "src/server.ts": "export const ok = true;\n",
    });
    const cfg = loadConfig(root);
    const pastMs = Date.now() + 60_000;
    writeCheckManifest(root, [""], cfg.spec, [], [{ ok: true, stage: "model", summary: "ok", detail: "" }], "all green", pastMs, [], true);
    const saved = JSON.parse(fs.readFileSync(path.join(root, ".spec-cache/check-manifest.json"), "utf8")) as {
      toolStamps: [string, string][];
      toolchainStamps: [string, string][];
    };
    expect(saved.toolStamps.some(([k]) => k.startsWith("targets/rust."))).toBe(false);
    expect(saved.toolStamps.some(([k]) => k.startsWith("targets/python."))).toBe(false);
    expect(saved.toolStamps.some(([k]) => k.startsWith("gen/rust."))).toBe(false);
    expect(saved.toolStamps.some(([k]) => k.startsWith("lint-polyglot."))).toBe(false);
    expect(saved.toolchainStamps.some(([k]) => k === "bin:bombadil" || k.startsWith("pw:"))).toBe(false);
  });

  it("fast-dispatches --help and doctor --json without loading pipeline.js", () => {
    const specEntry = entryFor("spec");
    const helpScript = [
      'import module from "node:module";',
      "const urls = [];",
      "module.registerHooks({ resolve(specifier, ctx, next) { const r = next(specifier, ctx); urls.push(r.url); return r; } });",
      'process.argv = [process.execPath, "spec", "--help"];',
      `await import(${JSON.stringify(pathToFileURL(specEntry).href)});`,
      'process.stderr.write(JSON.stringify(urls) + "\\n");',
    ].join(" ");
    const helpRes = spawnSync(process.execPath, ["--input-type=module", "-e", helpScript], {
      encoding: "utf8",
      env: { ...process.env, NODE_COMPILE_CACHE: "" },
    });
    expect(helpRes.status).toBe(0);
    expect(helpRes.stdout).toContain("usage: spec <command>");
    const helpUrls = JSON.parse(helpRes.stderr.trim().split("\n").at(-1)!) as string[];
    expect(helpUrls.some((u) => u.includes("/pipeline."))).toBe(false);
    expect(helpUrls.some((u) => u.includes("/typescript/"))).toBe(false);

    const root = makeProject({
      "package.json": JSON.stringify({ name: "doc-json-test", type: "module" }),
      "vibestack.json": JSON.stringify({ mode: "specs-only" }),
    });
    const doctorRes = spawnSync(process.execPath, [specEntry, "doctor", root, "--json"], {
      encoding: "utf8",
      env: { ...process.env, NODE_COMPILE_CACHE: "" },
    });
    const parsed = JSON.parse(doctorRes.stdout) as { ok: boolean; checks: unknown[] };
    expect(typeof parsed.ok).toBe("boolean");
    expect(Array.isArray(parsed.checks)).toBe(true);
  });
});
