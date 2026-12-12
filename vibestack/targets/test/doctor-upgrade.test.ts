import { execFile, execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";
import { checkPolyglotToolchainExtras, checkTargetToolchains, doctor, installPolyglotToolchains, projectNeedsChromium } from "../../doctor.ts";
import { parseAppDirResponse, planWebDevice, renderTerminalQr, runWebDevice } from "../../device-web.ts";
import { planPackage, runPackage, runPackageCommand } from "../../package.ts";
import { parseInitArgs } from "../../pipeline.ts";
import { detectTargetPresets } from "../../remote/presets.ts";
import {
  allCodeExtensions,
  allIgnoreDirs,
  allTargets,
  getTarget,
  loadTarget,
  REGISTERED_TARGET_LANGS,
  requireTarget,
} from "../index.ts";
import { gitignoreEntriesFor, initProject, upgradeProject } from "../../upgrade.ts";

const tempDirs: string[] = [];
const VIBESTACK_PKG_DIR = path.resolve(import.meta.dirname, "../../..");
const SPEC_CLI = path.join(VIBESTACK_PKG_DIR, "src", "spec.ts");

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function writeJson(file: string, data: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`, "utf8");
}

function runSpecCli(args: readonly string[], cwd: string): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    execFile(process.execPath, [SPEC_CLI, ...args], { cwd, encoding: "utf8" }, (error, stdout, stderr) => {
      const code = error === null ? 0 : typeof error.code === "number" ? error.code : 1;
      resolve({ code, stdout, stderr });
    });
  });
}

afterAll(() => {
  for (const dir of tempDirs) fs.rmSync(dir, { recursive: true, force: true });
});

describe("targets/index.ts registry", () => {
  it("registers and lazily loads all 8 built-in targets", async () => {
    expect([...REGISTERED_TARGET_LANGS].sort()).toEqual(["kotlin", "python", "rust", "solana", "solidity", "swift", "ts", "vibelang"]);

    for (const lang of REGISTERED_TARGET_LANGS) {
      const backend = await loadTarget(lang);
      expect(backend?.id).toBe(lang);
      expect(getTarget(lang)).toBe(backend);
    }

    const ids = allTargets().map((t) => t.id).sort();
    expect(ids).toEqual(["kotlin", "python", "rust", "solana", "solidity", "swift", "ts", "vibelang"]);

    expect(requireTarget("solidity").mode).toBe("contract-conformance");
    expect(requireTarget("solana").mode).toBe("contract-conformance");
    expect(requireTarget("swift").mode).toBe("native-core");
    expect(requireTarget("kotlin").mode).toBe("native-core");
    expect(() => requireTarget("specs-only")).toThrow(/unsupported Vibestack target language/);
  });

  it("aggregates code extensions and ignore dirs from registered targets", () => {
    const exts = allCodeExtensions();
    for (const ext of [".ts", ".vibe", ".rs", ".py", ".sol", ".swift", ".kt"]) {
      expect(exts.has(ext)).toBe(true);
    }

    const ignored = allIgnoreDirs();
    for (const dir of ["out", "cache", "broadcast", "lib", "target", ".anchor", "test-ledger", ".venv"]) {
      expect(ignored.has(dir)).toBe(true);
    }
  });
});

describe("vibestack device CLI (spec.ts)", () => {
  it("prints usage with --help", async () => {
    const dir = makeTempDir("vs-device-help-");
    const res = await runSpecCli(["device", "--help"], dir);
    expect(res.code).toBe(0);
    expect(res.stdout).toContain("usage: vibestack device");
    expect(res.stdout).toContain("--capacitor");
    expect(res.stdout).toContain("--allow-exposure");
  });

  it("validates mutually exclusive and malformed flags in --json mode", async () => {
    const dir = makeTempDir("vs-device-flags-");

    const bothPlatforms = await runSpecCli(["device", "--ios", "--android", "--json"], dir);
    expect(bothPlatforms.code).toBe(2);
    expect(JSON.parse(bothPlatforms.stdout)).toMatchObject({ ok: false, code: "INVALID_OPTION" });

    const badPort = await runSpecCli(["device", "--port", "99999", "--json"], dir);
    expect(badPort.code).toBe(2);
    expect(JSON.parse(badPort.stdout)).toMatchObject({ ok: false, code: "INVALID_OPTION" });

    const unknown = await runSpecCli(["device", "--bogus", "--json"], dir);
    expect(unknown.code).toBe(2);
    expect(JSON.parse(unknown.stdout)).toMatchObject({ ok: false, code: "INVALID_OPTION" });
  });

  it("returns UNSUPPORTED_MODE on a directory with no native app config", async () => {
    const dir = makeTempDir("vs-device-web-");
    const res = await runSpecCli(["device", "--json"], dir);
    expect(res.code).toBe(2);
    expect(JSON.parse(res.stdout)).toMatchObject({ ok: false, code: "UNSUPPORTED_MODE" });
  });

  it("enforces Capacitor config presence and non-loopback exposure guardrails", async () => {
    const missingDir = makeTempDir("vs-device-nocap-");
    const missingRes = await runSpecCli(["device", "--capacitor", "--android", "--json"], missingDir);
    expect(missingRes.code).toBe(2);
    expect(JSON.parse(missingRes.stdout)).toMatchObject({ ok: false, code: "NO_CONFIG" });

    const capDir = makeTempDir("vs-device-cap-");
    writeJson(path.join(capDir, "capacitor.config.json"), { appId: "dev.vibestack.demo", webDir: "dist" });
    const exposedRes = await runSpecCli(
      ["device", "--capacitor", "--android", "--host", "192.168.1.42", "--port", "5173", "--json"],
      capDir,
    );
    expect(exposedRes.code).toBe(2);
    expect(JSON.parse(exposedRes.stdout)).toMatchObject({ ok: false, code: "EXPOSURE_REFUSED" });
  });
});

describe("doctor Chromium skipping and polyglot target toolchains", () => {
  it("detects whether a project needs Chromium based on active owners", () => {
    const rustDir = makeTempDir("vs-doc-rust-");
    fs.writeFileSync(path.join(rustDir, "Cargo.toml"), '[package]\nname = "demo"\nversion = "0.1.0"\n', "utf8");
    expect(projectNeedsChromium(rustDir)).toBe(false);

    const pythonDir = makeTempDir("vs-doc-py-");
    writeJson(path.join(pythonDir, "vibestack.json"), { defaults: { lang: "python" } });
    expect(projectNeedsChromium(pythonDir)).toBe(false);

    const solidityDir = makeTempDir("vs-doc-sol-");
    writeJson(path.join(solidityDir, "vibestack.json"), {
      spec: { owners: { vault: { dir: "contracts", lang: "solidity" } } },
    });
    expect(projectNeedsChromium(solidityDir)).toBe(false);

    const solanaDir = makeTempDir("vs-doc-solana-");
    fs.writeFileSync(path.join(solanaDir, "Anchor.toml"), '[toolchain]\nanchor_version = "0.30.1"\n', "utf8");
    expect(projectNeedsChromium(solanaDir)).toBe(false);

    const specsOnlyDir = makeTempDir("vs-doc-specs-");
    writeJson(path.join(specsOnlyDir, "vibestack.json"), { mode: "specs-only" });
    expect(projectNeedsChromium(specsOnlyDir)).toBe(false);

    const hybridDir = makeTempDir("vs-doc-hybrid-");
    writeJson(path.join(hybridDir, "vibestack.json"), {
      spec: {
        owners: {
          api: { dir: "apps/api", lang: "rust" },
          web: { dir: "apps/web", lang: "ts" },
        },
      },
    });
    fs.mkdirSync(path.join(hybridDir, "apps/web"), { recursive: true });
    fs.writeFileSync(path.join(hybridDir, "apps/web/index.html"), "<!doctype html><html></html>\n", "utf8");
    expect(projectNeedsChromium(hybridDir)).toBe(true);

    const webDir = makeTempDir("vs-doc-web-");
    writeJson(path.join(webDir, "package.json"), { name: "web-app", type: "module", dependencies: { react: "^19.0.0" } });
    expect(projectNeedsChromium(webDir)).toBe(true);

    const backendOnlyTs = makeTempDir("vs-doc-backend-ts-");
    writeJson(path.join(backendOnlyTs, "package.json"), {
      name: "order-worker",
      type: "module",
      devDependencies: { vibelang: "0.0.13", "vibelang-vite": "0.0.13", vite: "8.3.5", vitest: "5.1.0" },
    });
    expect(projectNeedsChromium(backendOnlyTs)).toBe(false);

    const repoRoot = path.resolve(VIBESTACK_PKG_DIR, "../..");
    expect(projectNeedsChromium(path.join(repoRoot, "examples/order"))).toBe(false);
    expect(projectNeedsChromium(path.join(repoRoot, "template"))).toBe(true);
    expect(projectNeedsChromium(path.join(repoRoot, "examples/fullstack"))).toBe(true);
    expect(projectNeedsChromium(path.join(repoRoot, "examples/everything-dev"))).toBe(true);
    expect(projectNeedsChromium(path.join(repoRoot, "examples/rust-game"))).toBe(true);
    expect(projectNeedsChromium(path.join(repoRoot, "examples/python-llm"))).toBe(true);
  });

  it("omits Chromium, pnpm, stack, and unconfigured optional tools from doctor() on pure Rust, Python, and Solidity repos", async () => {
    const rustDir = makeTempDir("vs-doctor-run-rust-");
    writeJson(path.join(rustDir, "vibestack.json"), { defaults: { lang: "rust" } });
    const rustReport = await doctor(rustDir);
    expect(rustReport.checks.find((c) => c.name === "chromium")).toBeUndefined();
    expect(rustReport.checks.find((c) => c.name === "pnpm")).toBeUndefined();
    expect(rustReport.checks.find((c) => c.name === "stack")).toBeUndefined();
    expect(rustReport.checks.find((c) => c.name === "cargo-nextest")).toBeUndefined();
    expect(rustReport.checks.find((c) => c.name === "cargo-audit")).toBeUndefined();
    expect(rustReport.checks.find((c) => c.name === "cargo-deny")).toBeUndefined();
    expect(rustReport.checks.some((c) => c.name === "cargo")).toBe(true);
    expect(rustReport.checks.some((c) => c.name === "rustc")).toBe(true);

    const pyDir = makeTempDir("vs-doctor-run-py-");
    writeJson(path.join(pyDir, "vibestack.json"), { defaults: { lang: "python" } });
    const pyReport = await doctor(pyDir);
    expect(pyReport.checks.find((c) => c.name === "chromium")).toBeUndefined();
    expect(pyReport.checks.find((c) => c.name === "pnpm")).toBeUndefined();
    expect(pyReport.checks.find((c) => c.name === "stack")).toBeUndefined();
    expect(pyReport.checks.find((c) => c.name === "ty")).toBeUndefined();

    const solDir = makeTempDir("vs-doctor-run-sol-");
    writeJson(path.join(solDir, "vibestack.json"), {
      spec: { owners: { protocol: { dir: "contracts", lang: "solidity" } } },
    });
    const solReport = await doctor(solDir);
    expect(solReport.checks.find((c) => c.name === "chromium")).toBeUndefined();
    expect(solReport.checks.find((c) => c.name === "pnpm")).toBeUndefined();
    expect(solReport.checks.find((c) => c.name === "stack")).toBeUndefined();
    expect(solReport.checks.some((c) => c.name === "forge")).toBe(true);
    expect(solReport.checks.find((c) => c.name === "solc")).toBeUndefined();
    expect(solReport.checks.find((c) => c.name === "halmos")).toBeUndefined();
    expect(solReport.checks.find((c) => c.name === "slither")).toBeUndefined();
    expect(solReport.checks.find((c) => c.name === "aderyn")).toBeUndefined();
  });

  it("checks Rust, Python, Solidity, Solana, Swift, and Kotlin toolchains accurately", async () => {
    const makeMockOptions = (present: Record<string, string>, ci = false) => ({
      ci,
      findBinary: (name: string) => (name in present ? `/mock/bin/${name}` : undefined),
      readVersion: (bin: string) => Promise.resolve(present[path.basename(bin)]),
    });

    const rustDir = makeTempDir("vs-tc-rust-");
    writeJson(path.join(rustDir, "vibestack.json"), { defaults: { lang: "rust" } });
    const rustOk = await checkTargetToolchains(rustDir, makeMockOptions({ cargo: "cargo 1.85.0", rustc: "rustc 1.85.0" }));
    expect(rustOk.map((c) => [c.name, c.status])).toEqual([["cargo", "ok"], ["rustc", "ok"]]);
    const rustMissing = await checkTargetToolchains(rustDir, makeMockOptions({}));
    expect(rustMissing.map((c) => [c.name, c.status])).toEqual([["cargo", "fail"], ["rustc", "fail"]]);

    const pyDir = makeTempDir("vs-tc-py-");
    writeJson(path.join(pyDir, "vibestack.json"), { defaults: { lang: "python" } });
    const pyWithUv = await checkTargetToolchains(pyDir, makeMockOptions({ uv: "uv 0.6.0" }));
    expect(pyWithUv.map((c) => [c.name, c.status])).toEqual([
      ["uv", "ok"],
      ["python3", "warn"],
      ["ruff", "fail"],
      ["pyright", "fail"],
      ["pytest", "fail"],
    ]);
    const pyNone = await checkTargetToolchains(pyDir, makeMockOptions({}));
    expect(pyNone.find((c) => c.name === "python3")?.status).toBe("fail");

    const solDir = makeTempDir("vs-tc-sol-");
    writeJson(path.join(solDir, "vibestack.json"), {
      spec: { owners: { vault: { dir: "contracts", lang: "solidity", verify: "halmos" } } },
    });
    const solLocal = await checkTargetToolchains(solDir, makeMockOptions({ forge: "forge 1.0.0" }, false));
    expect(solLocal.map((c) => [c.name, c.status])).toEqual([["forge", "ok"], ["halmos", "warn"]]);
    const solCi = await checkTargetToolchains(solDir, makeMockOptions({ forge: "forge 1.0.0" }, true));
    expect(solCi.map((c) => [c.name, c.status])).toEqual([["forge", "ok"], ["halmos", "fail"]]);

    const solanaDir = makeTempDir("vs-tc-solana-");
    fs.writeFileSync(path.join(solanaDir, "Anchor.toml"), '[toolchain]\nanchor_version = "0.30.1"\n', "utf8");
    fs.mkdirSync(path.join(solanaDir, "programs/vault"), { recursive: true });
    fs.writeFileSync(path.join(solanaDir, "programs/vault/Cargo.toml"), '[package]\nname = "vault"\n[dependencies]\nanchor-lang = "0.30"\n', "utf8");
    writeJson(path.join(solanaDir, "vibestack.json"), {
      spec: {
        owners: {
          core: { dir: "crates/core", lang: "rust" },
          program: { dir: "programs/vault", lang: "solana" },
        },
      },
    });
    const solanaChecks = await checkTargetToolchains(solanaDir, makeMockOptions({ cargo: "cargo 1.85.0", rustc: "rustc 1.85.0" }));
    expect(solanaChecks.filter((c) => c.name === "cargo")).toHaveLength(1);
    expect(solanaChecks.find((c) => c.name === "anchor")?.status).toBe("warn");

    const pinocchioDir = makeTempDir("vs-tc-pinocchio-");
    fs.writeFileSync(path.join(pinocchioDir, "Anchor.toml"), '[toolchain]\n', "utf8");
    fs.writeFileSync(path.join(pinocchioDir, "Cargo.toml"), '[package]\nname = "pin"\n[dependencies]\npinocchio = "0.8"\n', "utf8");
    writeJson(path.join(pinocchioDir, "vibestack.json"), { defaults: { lang: "solana" } });
    const pinChecks = await checkTargetToolchains(pinocchioDir, makeMockOptions({ cargo: "cargo 1.85.0" }));
    expect(pinChecks.find((c) => c.name === "anchor")).toBeUndefined();

    const nativeDir = makeTempDir("vs-tc-native-");
    fs.mkdirSync(path.join(nativeDir, "android"), { recursive: true });
    fs.writeFileSync(path.join(nativeDir, "android", "gradlew"), "#!/bin/sh\n", "utf8");
    writeJson(path.join(nativeDir, "vibestack.json"), {
      spec: {
        owners: {
          ios: { dir: "ios", lang: "swift" },
          android: { dir: "android", lang: "kotlin" },
        },
      },
    });
    const nativeChecks = await checkTargetToolchains(nativeDir, makeMockOptions({ swift: "swift 6.1", gradlew: "Gradle 8.12" }));
    expect(nativeChecks.map((c) => [c.name, c.status])).toEqual([["swift", "ok"], ["gradle", "ok"]]);
    const swiftMissing = await checkTargetToolchains(nativeDir, makeMockOptions({}));
    expect(swiftMissing.find((c) => c.name === "swift")?.status).toBe("fail");
  });
});

describe("initProject and upgradeProject on non-Node / polyglot repos", () => {
  it("initializes pure Rust, Python, Solidity, and Solana repos without creating package.json or forcing VibeLang", () => {
    const cases: { name: string; manifest: string; content: string; expectedLang: string }[] = [
      { name: "rust", manifest: "Cargo.toml", content: '[package]\nname = "demo"\nversion = "0.1.0"\n', expectedLang: "rust" },
      { name: "python", manifest: "pyproject.toml", content: '[project]\nname = "demo"\nversion = "0.1.0"\n', expectedLang: "python" },
      { name: "solidity", manifest: "foundry.toml", content: '[profile.default]\nsrc = "src"\n', expectedLang: "solidity" },
      { name: "solana", manifest: "Anchor.toml", content: '[toolchain]\nanchor_version = "0.30.1"\n', expectedLang: "solana" },
    ];

    for (const tc of cases) {
      const dir = makeTempDir(`vs-init-${tc.name}-`);
      fs.writeFileSync(path.join(dir, tc.manifest), tc.content, "utf8");

      const first = initProject(dir, { yes: true, warn: () => {} });
      expect(first).toContain("vibestack.json");
      expect(first).toContain("spec/index.md");
      expect(fs.existsSync(path.join(dir, "package.json"))).toBe(false);
      expect(fs.existsSync(path.join(dir, "tsconfig.json"))).toBe(false);
      expect(fs.existsSync(path.join(dir, "vitest.config.ts"))).toBe(false);
      expect(fs.existsSync(path.join(dir, ".agents", ".vibestack-manifest.json"))).toBe(true);
      expect(fs.existsSync(path.join(dir, ".agents/skills/alchemy/SKILL.md"))).toBe(false);
      expect(fs.existsSync(path.join(dir, ".agents/skills/benchmark-checklist/SKILL.md"))).toBe(false);
      expect(fs.existsSync(path.join(dir, ".agents/skills/LICENSE.pstack"))).toBe(false);
      expect(fs.existsSync(path.join(dir, ".agents/skills/prove/SKILL.md"))).toBe(true);
      const agentsMd = fs.readFileSync(path.join(dir, "AGENTS.md"), "utf8");
      expect(agentsMd).toContain("vibestack check");
      expect(agentsMd).not.toContain("pnpm check");
      expect(agentsMd).not.toContain("pnpm selftest");
      expect(agentsMd).not.toContain("Alchemy");
      expect(agentsMd).not.toContain("CONTRIBUTING.md");
      expect(JSON.parse(fs.readFileSync(path.join(dir, "vibestack.json"), "utf8"))).toEqual({
        defaults: { lang: tc.expectedLang },
      });

      const second = initProject(dir, { yes: true, warn: () => {} });
      expect(second).toEqual([]);
    }
  });

  it("initProject keeps marker mentions in prose, comments, and fenced examples instead of treating them as the block", () => {
    const dir = makeTempDir("vs-init-marker-mention-");
    fs.writeFileSync(path.join(dir, "Cargo.toml"), '[package]\nname = "demo"\nversion = "0.1.0"\n', "utf8");
    const agents = [
      "# Mine",
      "The block opens with <!-- vibestack:start --> and closes with <!-- vibestack:end --> in the docs.",
      "```md",
      "<!-- vibestack:start -->",
      "example",
      "<!-- vibestack:end -->",
      "```",
      "Keep this line.",
      "",
    ].join("\n");
    fs.writeFileSync(path.join(dir, "AGENTS.md"), agents, "utf8");
    fs.writeFileSync(path.join(dir, ".gitignore"), "# see # vibestack:start for the generated entries\n", "utf8");

    initProject(dir, { yes: true, warn: () => {} });
    const after = fs.readFileSync(path.join(dir, "AGENTS.md"), "utf8");
    expect(after.startsWith(agents)).toBe(true);
    expect(after).toContain("\n<!-- vibestack:start -->\n");
    expect(after).toContain("vibestack check");
    const ignore = fs.readFileSync(path.join(dir, ".gitignore"), "utf8");
    expect(ignore.startsWith("# see # vibestack:start for the generated entries\n")).toBe(true);
    expect(ignore).toContain("\n# vibestack:start\n");
    expect(ignore).toContain("\n# vibestack:end\n");
    expect(initProject(dir, { yes: true, warn: () => {} })).toEqual([]);
  });

  it("initProject updates an indented marked block in place and keeps a four-space code example", () => {
    const dir = makeTempDir("vs-init-marker-indent-");
    fs.writeFileSync(path.join(dir, "Cargo.toml"), '[package]\nname = "demo"\nversion = "0.1.0"\n', "utf8");
    const agents = [
      "# Mine",
      "",
      "    <!-- vibestack:start -->",
      "    example",
      "    <!-- vibestack:end -->",
      "",
      "  <!-- vibestack:start -->",
      "stale procedure",
      "   <!-- vibestack:end -->",
      "",
    ].join("\n");
    fs.writeFileSync(path.join(dir, "AGENTS.md"), agents, "utf8");

    initProject(dir, { yes: true, warn: () => {} });
    const after = fs.readFileSync(path.join(dir, "AGENTS.md"), "utf8");
    expect(after).toContain("    <!-- vibestack:start -->\n    example\n    <!-- vibestack:end -->");
    expect(after).not.toContain("stale procedure");
    expect(after).toContain("vibestack check");
    expect(after.split("<!-- vibestack:start -->")).toHaveLength(3);
    expect(initProject(dir, { yes: true, warn: () => {} })).toEqual([]);
  });

  it("initProject keeps marker examples in list-nested fences instead of treating them as the block", () => {
    const dir = makeTempDir("vs-init-marker-list-fence-");
    fs.writeFileSync(path.join(dir, "Cargo.toml"), '[package]\nname = "demo"\nversion = "0.1.0"\n', "utf8");
    const agents = [
      "# Mine",
      "",
      "- item",
      "",
      "    ```md",
      "  <!-- vibestack:start -->",
      "  example",
      "  <!-- vibestack:end -->",
      "    ```",
      "- ```md",
      "  <!-- vibestack:start -->",
      "  example two",
      "  <!-- vibestack:end -->",
      "  ```",
      "",
    ].join("\n");
    fs.writeFileSync(path.join(dir, "AGENTS.md"), agents, "utf8");

    initProject(dir, { yes: true, warn: () => {} });
    const after = fs.readFileSync(path.join(dir, "AGENTS.md"), "utf8");
    expect(after.startsWith(agents)).toBe(true);
    expect(after).toContain("vibestack check");
    expect(after.split("<!-- vibestack:start -->")).toHaveLength(4);
    expect(initProject(dir, { yes: true, warn: () => {} })).toEqual([]);
  });

  it("initProject closes an unclosed fence before appending the block, so a second init is a no-op", () => {
    const dir = makeTempDir("vs-init-marker-unclosed-fence-");
    fs.writeFileSync(path.join(dir, "Cargo.toml"), '[package]\nname = "demo"\nversion = "0.1.0"\n', "utf8");
    const agents = ["# Mine", "", "```md", "<!-- vibestack:start -->", "example", ""].join("\n");
    fs.writeFileSync(path.join(dir, "AGENTS.md"), agents, "utf8");

    initProject(dir, { yes: true, warn: () => {} });
    const after = fs.readFileSync(path.join(dir, "AGENTS.md"), "utf8");
    expect(after).toContain("example\n```\n\n<!-- vibestack:start -->\n");
    expect(after).toContain("vibestack check");
    expect(after.split("<!-- vibestack:start -->")).toHaveLength(3);
    expect(initProject(dir, { yes: true, warn: () => {} })).toEqual([]);
  });

  it("does not force module type, pnpm@10.24.0, or vibelang deps when default target is non-JS even if package.json exists", () => {
    const dir = makeTempDir("vs-init-sol-with-pkg-");
    writeJson(path.join(dir, "vibestack.json"), { defaults: { lang: "solidity" } });
    const originalPkg = { name: "contracts-companion", private: true };
    writeJson(path.join(dir, "package.json"), originalPkg);

    initProject(dir, { yes: true, warn: () => {} });
    const afterPkg = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8")) as Record<string, unknown>;
    expect(afterPkg).toEqual(originalPkg);
    expect(afterPkg.type).toBeUndefined();
    expect(afterPkg.packageManager).toBeUndefined();
    expect(afterPkg.dependencies).toBeUndefined();
    expect(afterPkg.devDependencies).toBeUndefined();
    expect(fs.existsSync(path.join(dir, "tsconfig.json"))).toBe(false);
  });

  it("upgrades a pure Rust repo cleanly without creating package.json or running pnpm install", async () => {
    const dir = makeTempDir("vs-upgrade-rust-");
    fs.writeFileSync(path.join(dir, "Cargo.toml"), '[package]\nname = "demo"\nversion = "0.1.0"\n', "utf8");
    initProject(dir, { yes: true, warn: () => {} });

    const dry = await upgradeProject(dir, { from: VIBESTACK_PKG_DIR, dryRun: true, warn: () => {} });
    expect(dry.bumped).toEqual([]);
    expect(dry.pinned).toEqual([]);
    expect(fs.existsSync(path.join(dir, "package.json"))).toBe(false);

    const live = await upgradeProject(dir, { from: VIBESTACK_PKG_DIR, dryRun: false, warn: () => {} });
    expect(live.bumped).toEqual([]);
    expect(live.pinned).toEqual([]);
    expect(fs.existsSync(path.join(dir, "package.json"))).toBe(false);
    expect(fs.existsSync(path.join(dir, ".agents/skills/alchemy/SKILL.md"))).toBe(false);
    expect(fs.existsSync(path.join(dir, ".agents/skills/benchmark-checklist/SKILL.md"))).toBe(false);
    expect(live.doctor).toBeDefined();
    expect(live.doctor?.checks.find((c) => c.name === "chromium")).toBeUndefined();
    expect(live.doctor?.checks.find((c) => c.name === "pnpm")).toBeUndefined();
    expect(live.doctor?.checks.find((c) => c.name === "stack")).toBeUndefined();
    expect(live.doctor?.checks.some((c) => c.name === "cargo")).toBe(true);
  });

  it("classifies Anchor and Foundry repos with companion package.json as solana/solidity in initProject", () => {
    const anchorDir = makeTempDir("vs-init-anchor-pkg-");
    fs.writeFileSync(path.join(anchorDir, "Anchor.toml"), '[toolchain]\nanchor_version = "0.30.1"\n', "utf8");
    const origPkg = { name: "anchor-ts-tests", private: true };
    writeJson(path.join(anchorDir, "package.json"), origPkg);
    initProject(anchorDir, { yes: true, warn: () => {} });
    expect(JSON.parse(fs.readFileSync(path.join(anchorDir, "vibestack.json"), "utf8"))).toEqual({
      defaults: { lang: "solana" },
    });
    expect(JSON.parse(fs.readFileSync(path.join(anchorDir, "package.json"), "utf8"))).toEqual(origPkg);
    expect(fs.existsSync(path.join(anchorDir, "tsconfig.json"))).toBe(false);

    const foundryDir = makeTempDir("vs-init-foundry-pkg-");
    fs.writeFileSync(path.join(foundryDir, "foundry.toml"), '[profile.default]\nsrc = "src"\n', "utf8");
    writeJson(path.join(foundryDir, "package.json"), origPkg);
    initProject(foundryDir, { yes: true, warn: () => {} });
    expect(JSON.parse(fs.readFileSync(path.join(foundryDir, "vibestack.json"), "utf8"))).toEqual({
      defaults: { lang: "solidity" },
    });
    expect(JSON.parse(fs.readFileSync(path.join(foundryDir, "package.json"), "utf8"))).toEqual(origPkg);
    expect(fs.existsSync(path.join(foundryDir, "tsconfig.json"))).toBe(false);
  });

  it("honors explicit <version> on non-Node repos in upgradeProject", async () => {
    const dir = makeTempDir("vs-upgrade-py-ver-");
    fs.writeFileSync(path.join(dir, "pyproject.toml"), '[project]\nname = "demo"\n', "utf8");
    initProject(dir, { yes: true, warn: () => {} });

    const fakePkgParent = makeTempDir("vs-fake-pkg-");
    const fakePkg = path.join(fakePkgParent, "package");
    writeJson(path.join(fakePkg, "package.json"), { name: "vibestack", version: "9.8.7" });
    fs.writeFileSync(path.join(fakePkg, "SPEC.md"), "# Spec 9.8.7\n", "utf8");
    fs.writeFileSync(path.join(fakePkg, "AGENTS.md"), "# Agents 9.8.7\n", "utf8");
    fs.mkdirSync(path.join(fakePkg, ".agents", "skills", "sync"), { recursive: true });
    fs.writeFileSync(path.join(fakePkg, ".agents", "skills", "sync", "SKILL.md"), "# Sync 9.8.7\n", "utf8");
    const tgzPath = path.join(fakePkgParent, "vibestack-9.8.7.tgz");
    execFileSync("tar", ["-czf", tgzPath, "-C", fakePkgParent, "package"]);

    const upgraded = await upgradeProject(dir, { version: tgzPath, dryRun: true, warn: () => {} });
    expect(upgraded.toVersion).toBe("9.8.7");
    expect(upgraded.bumped).toContain("vibestack -> 9.8.7");
  });
});

describe("doctor Chromium for polyglot explore, toolchain extras, CLI help, device --uniffi flags, and remote lockfile guard", () => {
  it("requires Chromium in doctor whenever a Rust or Python owner enables explore", () => {
    const rustExplore = makeTempDir("vs-doc-rust-explore-");
    writeJson(path.join(rustExplore, "vibestack.json"), {
      defaults: { lang: "rust" },
      explore: { command: "cargo run --quiet -p game --bin game -- serve --port 0" },
    });
    expect(projectNeedsChromium(rustExplore)).toBe(true);

    const pyExplore = makeTempDir("vs-doc-py-explore-");
    writeJson(path.join(pyExplore, "vibestack.json"), {
      defaults: { lang: "python" },
      explore: { url: "http://127.0.0.1:8000", command: "uv run python -m app" },
    });
    expect(projectNeedsChromium(pyExplore)).toBe(true);

    const rustOwnerExplore = makeTempDir("vs-doc-rust-owner-explore-");
    writeJson(path.join(rustOwnerExplore, "vibestack.json"), {
      spec: {
        owners: {
          game: { dir: ".", lang: "rust", explore: { command: "cargo run --bin game" } },
        },
      },
    });
    expect(projectNeedsChromium(rustOwnerExplore)).toBe(true);
  });

  it("reports optional rustfmt and configured ty checks in checkPolyglotToolchainExtras", async () => {
    const makeMockOptions = (present: Record<string, string>) => ({
      findBinary: (name: string) => (name in present ? `/mock/bin/${name}` : undefined),
      readVersion: (bin: string) => Promise.resolve(present[path.basename(bin)]),
    });

    const rustDir = makeTempDir("vs-extra-rust-");
    writeJson(path.join(rustDir, "vibestack.json"), { defaults: { lang: "rust" } });
    const rustExtras = await checkPolyglotToolchainExtras(rustDir, { ...makeMockOptions({}), includeOptionalNextest: false });
    expect(rustExtras.find((c) => c.name === "rustfmt")?.status).toBe("warn");
    expect(rustExtras.find((c) => c.name === "cargo-nextest")).toBeUndefined();
    expect(rustExtras.find((c) => c.name === "cargo-audit")).toBeUndefined();
    expect(rustExtras.find((c) => c.name === "cargo-deny")).toBeUndefined();

    const pyDir = makeTempDir("vs-extra-py-");
    writeJson(path.join(pyDir, "vibestack.json"), { defaults: { lang: "python" } });
    const pyExtras = await checkPolyglotToolchainExtras(pyDir, makeMockOptions({}));
    expect(pyExtras.find((c) => c.name === "ty")).toBeUndefined();

    const pyTyDir = makeTempDir("vs-extra-py-ty-");
    writeJson(path.join(pyTyDir, "vibestack.json"), { defaults: { lang: "python" }, stages: { types: "ty" } });
    const pyExtrasFail = await checkPolyglotToolchainExtras(pyTyDir, makeMockOptions({}));
    expect(pyExtrasFail.find((c) => c.name === "ty")?.status).toBe("fail");
    const pyTyToolchains = await checkTargetToolchains(pyTyDir, makeMockOptions({}));
    expect(pyTyToolchains.find((c) => c.name === "pyright")).toBeUndefined();
  });

  it("documents compare, mutate, and device in vibestack --help and accepts UniFFI flags on vibestack device", async () => {
    const dir = makeTempDir("vs-cli-help-");
    const helpRes = await runSpecCli(["--help"], dir);
    expect(helpRes.code).toBe(0);
    expect(helpRes.stdout).toContain("compare");
    expect(helpRes.stdout).toContain("mutate");
    expect(helpRes.stdout).toContain("device");

    const devHelp = await runSpecCli(["device", "--help"], dir);
    expect(devHelp.code).toBe(0);
    expect(devHelp.stdout).toContain("--scheme");
    expect(devHelp.stdout).toContain("--bundle-id");
    expect(devHelp.stdout).toContain("--simulator");

    const conflict = await runSpecCli(
      ["device", "--uniffi", "--ios", "--target", "sim-a", "--simulator", "sim-b", "--scheme", "MyApp", "--bundle-id", "com.example.app", "--json"],
      dir,
    );
    expect(conflict.code).toBe(2);
    expect(JSON.parse(conflict.stdout)).toMatchObject({ ok: false, code: "INVALID_OPTION" });

    const missingPlatform = await runSpecCli(
      ["device", "--uniffi", "--scheme", "MyApp", "--bundle-id", "com.example.app", "--simulator", "sim-a", "--json"],
      dir,
    );
    expect(missingPlatform.code).toBe(2);
    expect(JSON.parse(missingPlatform.stdout).message).toContain("--ios or --android");
  });

  it("uses --locked/--frozen in remote detectTargetPresets only when Cargo.lock/uv.lock exist", () => {
    const rustNoLock = makeTempDir("vs-remote-rust-nolock-");
    fs.writeFileSync(path.join(rustNoLock, "Cargo.toml"), '[package]\nname = "demo"\n', "utf8");
    expect(detectTargetPresets(rustNoLock).setup).toEqual(["cargo fetch"]);

    const rustWithLock = makeTempDir("vs-remote-rust-lock-");
    fs.writeFileSync(path.join(rustWithLock, "Cargo.toml"), '[package]\nname = "demo"\n', "utf8");
    fs.writeFileSync(path.join(rustWithLock, "Cargo.lock"), "# lock\n", "utf8");
    expect(detectTargetPresets(rustWithLock).setup).toEqual(["cargo fetch --locked"]);

    const pyNoLock = makeTempDir("vs-remote-py-nolock-");
    fs.writeFileSync(path.join(pyNoLock, "pyproject.toml"), '[project]\nname = "demo"\n', "utf8");
    expect(detectTargetPresets(pyNoLock).setup).toEqual(["uv sync"]);

    const pyWithLock = makeTempDir("vs-remote-py-lock-");
    fs.writeFileSync(path.join(pyWithLock, "pyproject.toml"), '[project]\nname = "demo"\n', "utf8");
    fs.writeFileSync(path.join(pyWithLock, "uv.lock"), "version = 1\n", "utf8");
    expect(detectTargetPresets(pyWithLock).setup).toEqual(["uv sync --frozen"]);
  });
});

describe("init --lang, target-aware .gitignore, doctor polyglot --install, device-web, and vibestack package", () => {
  it("parses init --lang and writes ecosystem-specific .gitignore entries without JS boilerplate on non-Node repos", () => {
    expect(parseInitArgs(["--lang", "rust", "--yes"])).toEqual({
      dir: undefined,
      options: { lang: "rust", yes: true },
    });
    expect(parseInitArgs(["--lang=python", "my-dir"])).toEqual({
      dir: "my-dir",
      options: { lang: "python" },
    });
    expect(() => parseInitArgs(["--lang", "rust", "--mode", "vibelang"])).toThrow(/cannot be combined/);
    expect(() => parseInitArgs(["--lang", "bogus"])).toThrow(/--lang must be one of/);

    const rustDir = makeTempDir("vs-init-lang-rust-");
    initProject(rustDir, { lang: "rust", yes: true, warn: () => {} });
    const rustIgnore = fs.readFileSync(path.join(rustDir, ".gitignore"), "utf8");
    expect(rustIgnore).toContain("target/");
    expect(rustIgnore).toContain(".spec-cache/");
    expect(rustIgnore).not.toContain("node_modules/");
    expect(rustIgnore).not.toContain(".vibe/");
    expect(rustIgnore).not.toContain("test/__traces__/");
    expect(JSON.parse(fs.readFileSync(path.join(rustDir, "vibestack.json"), "utf8"))).toEqual({
      defaults: { lang: "rust" },
    });

    const pyDir = makeTempDir("vs-init-lang-py-");
    initProject(pyDir, { lang: "python", yes: true, warn: () => {} });
    const pyEntries = gitignoreEntriesFor(pyDir, "python");
    expect(pyEntries).toEqual(expect.arrayContaining([".venv/", "__pycache__/", ".pytest_cache/", ".spec-cache/"]));
    expect(pyEntries).not.toContain("node_modules/");

    const solDir = makeTempDir("vs-init-lang-sol-");
    const solEntries = gitignoreEntriesFor(solDir, "solidity");
    expect(solEntries).toEqual(expect.arrayContaining(["out/", "cache/", "broadcast/", ".spec-cache/"]));
    expect(solEntries).not.toContain("node_modules/");

    const specsDir = makeTempDir("vs-init-lang-specs-");
    initProject(specsDir, { lang: "specs-only", yes: true, warn: () => {} });
    expect(JSON.parse(fs.readFileSync(path.join(specsDir, "vibestack.json"), "utf8"))).toEqual({ mode: "specs-only" });
    expect(fs.readFileSync(path.join(specsDir, ".gitignore"), "utf8")).not.toContain("node_modules/");

    const plainTsDir = makeTempDir("vs-init-plain-ts-");
    writeJson(path.join(plainTsDir, "package.json"), { name: "plain-ts", type: "module" });
    initProject(plainTsDir, { mode: "typescript", yes: true, warn: () => {} });
    const plainTsIgnore = fs.readFileSync(path.join(plainTsDir, ".gitignore"), "utf8");
    expect(plainTsIgnore).toContain("node_modules/");
    expect(plainTsIgnore).toContain("dist/");
    expect(plainTsIgnore).not.toContain(".vibe/");
    expect(plainTsIgnore).not.toContain(".turbo/");
    expect(plainTsIgnore).not.toContain(".alchemy/");
    expect(plainTsIgnore).not.toContain(".wrangler/");
    expect(fs.existsSync(path.join(plainTsDir, ".agents/skills/alchemy/SKILL.md"))).toBe(false);
    expect(fs.existsSync(path.join(plainTsDir, ".agents/skills/benchmark-checklist/SKILL.md"))).toBe(false);

    const specsWithPkg = makeTempDir("vs-init-specs-pkg-");
    writeJson(path.join(specsWithPkg, "package.json"), { name: "specs-pkg" });
    writeJson(path.join(specsWithPkg, "vibestack.json"), { mode: "specs-only" });
    const specsPkgEntries = gitignoreEntriesFor(specsWithPkg);
    expect(specsPkgEntries).toContain("node_modules/");
    expect(specsPkgEntries).not.toContain(".vibe/");
    expect(specsPkgEntries).not.toContain(".alchemy/");
    expect(specsPkgEntries).not.toContain(".wrangler/");
    expect(specsPkgEntries).not.toContain(".turbo/");
  });

  it("uses non-Node command hints in doctor(), probes advisory tools, and installs Rust/Python toolchains on --install", async () => {
    const rustDir = makeTempDir("vs-doc-nonnode-");
    writeJson(path.join(rustDir, "vibestack.json"), { defaults: { lang: "rust" } });
    const report = await doctor(rustDir);
    const skills = report.checks.find((c) => c.name === "skills");
    const manifest = report.checks.find((c) => c.name === "manifest");
    expect(skills?.detail).toContain("vibestack init");
    expect(skills?.detail).not.toContain("pnpm exec vibestack");
    expect(manifest?.detail).toContain("vibestack init");
    expect(manifest?.detail).not.toContain("pnpm exec vibestack");

    const mockMissing = {
      ci: false,
      findBinary: () => undefined,
      readVersion: () => Promise.resolve(undefined),
    };
    const pyCrosshairDir = makeTempDir("vs-doc-crosshair-");
    writeJson(path.join(pyCrosshairDir, "vibestack.json"), {
      defaults: { lang: "python" },
      stages: { verify: "crosshair" },
    });
    const pyProbes = await checkTargetToolchains(pyCrosshairDir, mockMissing);
    expect(pyProbes.find((c) => c.name === "crosshair")?.status).toBe("fail");

    const solKontrolDir = makeTempDir("vs-doc-kontrol-");
    writeJson(path.join(solKontrolDir, "vibestack.json"), {
      spec: {
        owners: {
          vault: { dir: "contracts", lang: "solidity", verify: "kontrol" },
          auditor: { dir: "audits", lang: "solidity", verify: "slither" },
          staticCheck: { dir: "static", lang: "solidity", verify: "aderyn" },
        },
      },
    });
    const solProbes = await checkTargetToolchains(solKontrolDir, { ...mockMissing, ci: true });
    expect(solProbes.find((c) => c.name === "kontrol")?.status).toBe("fail");
    const solExtras = await checkPolyglotToolchainExtras(solKontrolDir, mockMissing);
    expect(solExtras.map((c) => c.name)).toEqual(expect.arrayContaining(["slither", "aderyn"]));

    const solanaDir = makeTempDir("vs-doc-solana-extras-");
    writeJson(path.join(solanaDir, "vibestack.json"), { defaults: { lang: "solana" }, stages: { verify: "audit" } });
    fs.writeFileSync(path.join(solanaDir, "Anchor.toml"), '[toolchain]\n', "utf8");
    fs.writeFileSync(path.join(solanaDir, "Cargo.toml"), '[package]\nname = "sol"\n[dependencies]\nanchor-lang = "0.30"\n', "utf8");
    fs.mkdirSync(path.join(solanaDir, "trident-tests"), { recursive: true });
    const solanaProbes = await checkTargetToolchains(solanaDir, mockMissing);
    expect(solanaProbes.map((c) => c.name)).toEqual(expect.arrayContaining(["cargo", "solana", "cargo-build-sbf", "anchor"]));
    const solanaExtras = await checkPolyglotToolchainExtras(solanaDir, mockMissing);
    expect(solanaExtras.map((c) => c.name)).toEqual(expect.arrayContaining(["cargo-audit", "cargo-deny", "trident"]));

    const installedCalls: { cmd: string; args: readonly string[]; cwd: string }[] = [];
    const rustInstallActions = await installPolyglotToolchains(rustDir, {
      findBinary: (name) => (name === "rustup" ? "/mock/rustup" : undefined),
      readVersion: () => Promise.resolve(undefined),
      runInstall: (cmd, args, cwd) => {
        installedCalls.push({ cmd, args, cwd });
        return Promise.resolve({ ok: true, output: "" });
      },
    });
    expect(rustInstallActions).toEqual(["rustup component add clippy rustfmt"]);
    expect(installedCalls[0]).toMatchObject({ cmd: "/mock/rustup", args: ["component", "add", "clippy", "rustfmt"] });

    const pyInstallDir = makeTempDir("vs-doc-py-install-");
    writeJson(path.join(pyInstallDir, "vibestack.json"), { defaults: { lang: "python" } });
    fs.writeFileSync(path.join(pyInstallDir, "pyproject.toml"), '[project]\nname = "demo"\n', "utf8");
    const pyCalls: { cmd: string; args: readonly string[] }[] = [];
    const pyActions = await installPolyglotToolchains(pyInstallDir, {
      findBinary: (name) => (name === "uv" ? "/mock/uv" : undefined),
      readVersion: () => Promise.resolve(undefined),
      runInstall: (cmd, args) => {
        pyCalls.push({ cmd, args });
        return Promise.resolve({ ok: true, output: "" });
      },
    });
    expect(pyActions.some((a) => a.startsWith("uv sync --dev"))).toBe(true);
    expect(pyActions).toContain("uv tool install ruff");
    expect(pyActions).toContain("uv tool install pyright");
    expect(pyCalls.map((c) => c.args)).toEqual([
      ["sync", "--dev"],
      ["tool", "install", "ruff"],
      ["tool", "install", "pyright"],
    ]);
  });

  it("plans and runs device-web LAN/QR preview, parses JSON/plain app-dir responses, and preserves UNSUPPORTED_MODE on empty dirs", async () => {
    expect(parseAppDirResponse(" /srv/web-app \n")).toEqual({ root: "/srv/web-app" });
    expect(parseAppDirResponse('{"root":"/srv/mini-llm","name":"mini-llm","lang":"python"}')).toEqual({
      root: "/srv/mini-llm",
      name: "mini-llm",
      lang: "python",
    });
    expect(parseAppDirResponse("")).toBeUndefined();

    const qr = renderTerminalQr("http://192.168.1.42:8000");
    expect(qr.split("\n").length).toBeGreaterThan(8);
    expect(/[█▀▄]/.test(qr)).toBe(true);

    const emptyDir = makeTempDir("vs-web-empty-");
    expect(() => planWebDevice({ appDir: emptyDir })).toThrow(/No native app configuration or web server command/);

    const pyWebDir = makeTempDir("vs-web-py-");
    writeJson(path.join(pyWebDir, "vibestack.json"), {
      defaults: { lang: "python" },
      studio: { dev: "PYTHONPATH=.:src uv run --no-sync python -m mini_llm.server --port 8000" },
    });
    const lanPlan = planWebDevice({ appDir: pyWebDir, lanIps: ["192.168.1.50"] });
    expect(lanPlan.mode).toBe("web");
    expect(lanPlan.port).toBe(8000);
    expect(lanPlan.host).toBe("0.0.0.0");
    expect(lanPlan.networkUrls).toEqual(["http://192.168.1.50:8000"]);
    expect(lanPlan.warning).toBeTruthy();
    expect(lanPlan.qr).toBeTruthy();
    expect(lanPlan.serverCommand?.command).toBe("uv");
    expect(lanPlan.serverCommand?.env?.PYTHONPATH).toBe(".:src");
    expect(lanPlan.serverCommand?.args).toContain("--host");

    const androidSteps: string[] = [];
    const reusedResult = await runWebDevice({
      appDir: pyWebDir,
      platform: "android",
      target: "emulator-5554",
      probeAppDir: () => Promise.resolve({ root: pyWebDir, name: "mini-llm", lang: "python" }),
      executor: (step) => {
        androidSteps.push(`${step.command} ${step.args.join(" ")}`);
        return Promise.resolve({ ok: true, exitCode: 0, stdout: "", stderr: "" });
      },
    });
    expect(reusedResult.reused).toBe(true);
    expect(reusedResult.port).toBe(8000);
    expect(androidSteps.some((s) => s.includes("reverse tcp:8000 tcp:8000"))).toBe(true);
    expect(androidSteps.some((s) => s.includes("android.intent.action.VIEW"))).toBe(true);
  });

  it("plans and executes vibestack package --dry-run --json across polyglot targets and Dockerfiles", async () => {
    const hybridDir = makeTempDir("vs-pkg-hybrid-");
    writeJson(path.join(hybridDir, "vibestack.json"), {
      spec: {
        owners: {
          api: { dir: "crates/api", lang: "rust" },
          ml: { dir: "services/ml", lang: "python" },
          contracts: { dir: "contracts", lang: "solidity" },
          program: { dir: "programs/vault", lang: "solana" },
        },
      },
    });
    fs.mkdirSync(path.join(hybridDir, "crates", "api"), { recursive: true });
    fs.writeFileSync(path.join(hybridDir, "crates", "api", "Cargo.toml"), '[package]\nname = "api"\n', "utf8");
    fs.writeFileSync(path.join(hybridDir, "crates", "api", "Cargo.lock"), "version = 4\n", "utf8");
    fs.mkdirSync(path.join(hybridDir, "services", "ml"), { recursive: true });
    fs.writeFileSync(path.join(hybridDir, "services", "ml", "pyproject.toml"), '[project]\nname = "ml"\n', "utf8");
    fs.mkdirSync(path.join(hybridDir, "contracts", "script"), { recursive: true });
    fs.writeFileSync(path.join(hybridDir, "contracts", "foundry.toml"), "[profile.default]\n", "utf8");
    fs.writeFileSync(path.join(hybridDir, "contracts", "script", "Deploy.s.sol"), "// deploy\n", "utf8");
    fs.mkdirSync(path.join(hybridDir, "programs", "vault"), { recursive: true });
    fs.writeFileSync(path.join(hybridDir, "programs", "vault", "Anchor.toml"), "[programs.localnet]\n", "utf8");
    fs.writeFileSync(path.join(hybridDir, "Dockerfile"), "FROM debian:bookworm-slim\nCMD [\"true\"]\n", "utf8");

    const planned = planPackage(hybridDir, { hasBin: (bin) => bin === "uv" || bin === "anchor" });
    expect(planned.map((s) => `${s.target}:${s.label}`)).toEqual(expect.arrayContaining([
      "rust:cargo build --release",
      "python:uv build",
      "solidity:forge build --sizes",
      "solidity:forge script dry-run (script/Deploy.s.sol)",
      "solana:anchor build",
      "docker:verify Dockerfile",
    ]));
    expect(planned.find((s) => s.target === "rust")?.args).toContain("--locked");

    const cliDry = await runSpecCli(["package", "--dry-run", "--json"], hybridDir);
    expect(cliDry.code).toBe(0);
    const parsedDry = JSON.parse(cliDry.stdout) as { ok: boolean; dryRun: boolean; steps: { step: { target: string } }[] };
    expect(parsedDry.ok).toBe(true);
    expect(parsedDry.dryRun).toBe(true);
    expect(parsedDry.steps.map((s) => s.step.target)).toEqual(expect.arrayContaining(["rust", "python", "solidity", "solana", "docker"]));

    const everyDir = makeTempDir("vs-pkg-every-");
    writeJson(path.join(everyDir, "package.json"), { name: "every-demo", type: "module", scripts: { build: "echo ok" } });
    fs.writeFileSync(
      path.join(everyDir, "bos.app.ts"),
      'export const bosApp = { id: "demo-plugin", contract: {}, mounts: [{ route: "/demo" }] };\n',
      "utf8",
    );
    fs.writeFileSync(path.join(everyDir, "Dockerfile"), "FROM node:26-slim\n", "utf8");
    const liveEvery = await runPackage(everyDir, {
      runCommand: () => Promise.resolve({ ok: true, exitCode: 0, output: "built" }),
    });
    expect(liveEvery.ok).toBe(true);
    expect(liveEvery.steps.map((s) => s.step.target)).toEqual(["everything-dev", "everything-dev", "docker"]);

    expect(await runPackageCommand(["--owner", "typo", everyDir])).toBe(2);
    expect(await runPackageCommand(["--target", "rustt", everyDir])).toBe(2);
    expect(await runPackageCommand(["--owner", "api", "--target", "docker", hybridDir])).toBe(2);
    expect(await runPackageCommand(["--dry-run", "--owner", "api", "--target", "rust", hybridDir])).toBe(0);
    const logged = vi.spyOn(console, "log").mockImplementation(() => undefined);
    expect(await runPackageCommand(["--json", "--owner", "typo", everyDir])).toBe(2);
    expect(await runPackageCommand(["--json", "--owner", "api", "--target", "docker", hybridDir])).toBe(2);
    const [typoJson, pairJson] = logged.mock.calls.map(([line]) => JSON.parse(String(line)) as unknown);
    logged.mockRestore();
    expect(typoJson).toMatchObject({ ok: false, steps: [], error: expect.stringContaining("--owner typo matches no packaging owner") });
    expect(pairJson).toMatchObject({ ok: false, steps: [], error: expect.stringContaining("--owner api --target docker matches no packaging steps") });
    expect(await runPackageCommand(["--dry-run", "--target", "docker", everyDir])).toBe(0);
    expect(await runPackageCommand([makeTempDir("vs-pkg-empty-")])).toBe(0);

    const dupDir = makeTempDir("vs-pkg-dup-");
    writeJson(path.join(dupDir, "package.json"), { name: "dup-demo", type: "module", scripts: { build: "echo ok" } });
    writeJson(path.join(dupDir, "vibestack.json"), { mode: "typescript", spec: { owners: { app: "apps/app" } } });
    fs.mkdirSync(path.join(dupDir, "apps", "app"), { recursive: true });
    fs.writeFileSync(
      path.join(dupDir, "apps", "app", "bos.app.ts"),
      'export const bosApp = { id: "demo-plugin", contract: {}, mounts: [{ route: "/demo" }] };\n',
      "utf8",
    );
    expect(planPackage(dupDir).map((step) => step.owner)).not.toContain(".");
    expect(await runPackageCommand(["--dry-run", "--owner", ".", dupDir])).toBe(0);

    const helpRes = await runSpecCli(["--help"], hybridDir);
    expect(helpRes.stdout).toContain("package");
    expect(helpRes.stdout).toContain("--only");
    expect(helpRes.stdout).toContain("--lang");
  });
});
