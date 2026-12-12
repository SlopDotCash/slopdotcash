import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { onPath } from "../../run.ts";
import {
  computeStoryFingerprint,
  discoverCodeDirs,
  discoverStories,
  extractDirectImports,
  isRunnableTestPath,
  planQa,
  QA_INDEX_FILE,
  QA_INDEX_VERSION,
  QA_RECEIPTS_FILE,
  QA_SCHEMA_VERSION,
  readQaReceipts,
  runQaCommand,
  stripLeadingCodeDir,
} from "../index.ts";
import {
  assertPathWithinRoot,
  buildQaPytestEnv,
  cargoRunner,
  foundryRunner,
  gradleRunner,
  parseCargoArtifactExecutables,
  parseCargoNextestJson,
  parseCargoTestOutput,
  parseFoundryTestJson,
  parseJunitXml,
  pytestRunner,
  readCargoManifestPackageName,
  resolveCargoFileTarget,
  resolveSafeGradlewPath,
  selectQaRunner,
  spawnSafe,
  swiftRunner,
  vitestRunner,
} from "../runners.ts";

const cite = (specPath: string, title: string): string => `${specPath}, "${title}"`;
const dirsToClean: string[] = [];

function makeProject(files: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-qa-polyglot-"));
  dirsToClean.push(dir);
  for (const [rel, content] of Object.entries(files)) {
    const target = path.join(dir, rel);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content);
  }
  return dir;
}

afterEach(() => {
  for (const dir of dirsToClean.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("qa/runners parsers and selection", () => {
  it("parses JUnit XML with passed, failed, error, CDATA, XML entities, and skipped testcases", () => {
    const xml = `<?xml version="1.0" encoding="utf-8"?>
<testsuites>
  <testsuite name="pytest" tests="4" failures="1" errors="1" skipped="1">
    <testcase classname="tests.test_math" name="test_add" file="tests/test_math.py" time="0.015" />
    <testcase classname="tests.test_math" name="test_sub" file="tests/test_math.py" time="0.025">
      <failure message="assert 1 == 2 &amp; ok"><![CDATA[AssertionError: 1 != 2 <expected>]]></failure>
    </testcase>
    <testcase classname="tests.test_math" name="test_err" time="0.005">
      <error message="RuntimeError">boom</error>
    </testcase>
    <testcase classname="tests.test_math" name="test_skip" time="0.001">
      <skipped message="not ready" />
    </testcase>
  </testsuite>
</testsuites>`;

    const cases = parseJunitXml(xml);
    expect(cases).toHaveLength(4);
    expect(cases[0]).toEqual({
      classname: "tests.test_math",
      name: "test_add",
      file: "tests/test_math.py",
      status: "passed",
      durationMs: 15,
      failureMessages: [],
    });
    expect(cases[1]!.status).toBe("failed");
    expect(cases[1]!.failureMessages[0]).toContain("assert 1 == 2 & ok");
    expect(cases[1]!.failureMessages[0]).toContain("AssertionError: 1 != 2 <expected>");
    expect(cases[2]!.status).toBe("failed");
    expect(cases[2]!.failureMessages[0]).toContain("RuntimeError");
    expect(cases[3]!.status).toBe("skipped");
  });

  it("parses cargo-nextest libtest-json-plus and standard cargo test output", () => {
    const nextest = [
      JSON.stringify({ type: "suite", event: "started", test_count: 3 }),
      JSON.stringify({ type: "test", event: "ok", name: "auth::test_login", exec_time: 0.012 }),
      JSON.stringify({ type: "test", event: "failed", name: "auth::test_reject", exec_time: 0.034, stdout: "assertion failed: left == right" }),
      JSON.stringify({ type: "test", event: "ignored", name: "auth::test_slow", exec_time: 0 }),
    ].join("\n");

    const nextestAssertions = parseCargoNextestJson(nextest);
    expect(nextestAssertions).toHaveLength(3);
    expect(nextestAssertions[0]).toMatchObject({ fullName: "auth::test_login", title: "test_login", status: "passed", durationMs: 12 });
    expect(nextestAssertions[1]).toMatchObject({ fullName: "auth::test_reject", status: "failed", durationMs: 34 });
    expect(nextestAssertions[1]!.failureMessages[0]).toContain("assertion failed");
    expect(nextestAssertions[2]!.status).toBe("skipped");

    const cargoStd = [
      "running 3 tests",
      "test auth::test_login ... ok",
      "test auth::test_reject ... FAILED",
      "test auth::test_slow ... ignored",
      "",
      "failures:",
      "",
      "---- auth::test_reject stdout ----",
      "thread 'auth::test_reject' panicked at 'boom'",
      "",
      "failures:",
      "    auth::test_reject",
      "",
      "test result: FAILED. 1 passed; 1 failed; 1 ignored",
    ].join("\n");

    const cargoAssertions = parseCargoTestOutput(cargoStd);
    expect(cargoAssertions).toHaveLength(3);
    expect(cargoAssertions[0]!.status).toBe("passed");
    expect(cargoAssertions[1]!.status).toBe("failed");
    expect(cargoAssertions[1]!.failureMessages[0]).toContain("panicked at 'boom'");
    expect(cargoAssertions[2]!.status).toBe("skipped");
  });

  it("parses forge test --json output with compiler log preamble and mixed duration formats", () => {
    const forgeOut = [
      "[⠒] Compiling...",
      "[⠑] Compiling 1 files with Solc 0.8.28",
      JSON.stringify({
        "test/Vault.t.sol:VaultTest": {
          duration: { secs: 0, nanos: 12_000_000 },
          test_results: {
            "testDeposit()": { status: "Success", reason: null, duration: { secs: 0, nanos: 4_000_000 }, decoded_logs: [] },
            "testWithdrawOverdraft()": {
              status: "Failure",
              reason: "InsufficientBalance()",
              duration: "3.5ms",
              decoded_logs: ["balance=0"],
            },
          },
        },
      }),
    ].join("\n");

    const parsed = parseFoundryTestJson(forgeOut);
    const vault = parsed.get("test/Vault.t.sol");
    expect(vault).toBeDefined();
    expect(vault!.passed).toBe(false);
    expect(vault!.assertions).toHaveLength(2);
    expect(vault!.assertions[0]).toMatchObject({ title: "testDeposit()", status: "passed", durationMs: 4 });
    expect(vault!.assertions[1]).toMatchObject({ title: "testWithdrawOverdraft()", status: "failed", durationMs: 4 });
    expect(vault!.messages[0]).toContain("InsufficientBalance()");
    expect(vault!.messages[0]).toContain("balance=0");
  });

  it("selects the right QaRunner for every language extension and ownerLang", () => {
    expect(selectQaRunner("test/app.test.ts")).toBe(vitestRunner);
    expect(selectQaRunner("crates/api/tests/auth.rs")).toBe(cargoRunner);
    expect(selectQaRunner("services/ml/tests/test_score.py")).toBe(pytestRunner);
    expect(selectQaRunner("contracts/test/Vault.t.sol")).toBe(foundryRunner);
    expect(selectQaRunner("ios/Tests/AppTests.swift")).toBe(swiftRunner);
    expect(selectQaRunner("android/app/src/test/kotlin/AppTest.kt")).toBe(gradleRunner);
    expect(selectQaRunner("unknown/file", "rust")).toBe(cargoRunner);
    expect(selectQaRunner("unknown/file", "python")).toBe(pytestRunner);
    expect(selectQaRunner("unknown/file", "solidity")).toBe(foundryRunner);
    expect(selectQaRunner("unknown/file", "swift")).toBe(swiftRunner);
    expect(selectQaRunner("unknown/file", "kotlin")).toBe(gradleRunner);
  });

  it("enforces path containment and Gradle wrapper symlink/executability safety", () => {
    const outside = makeProject({ "evil.sh": "#!/bin/sh\necho pwned\n" });
    fs.chmodSync(path.join(outside, "evil.sh"), 0o755);

    const root = makeProject({
      "android/settings.gradle.kts": 'include(":app")\n',
      "android/gradlew-nonexec": "#!/bin/sh\nexit 0\n",
    });

    expect(() => assertPathWithinRoot(root, "../outside.py")).toThrow(/escapes project root/i);
    expect(() => assertPathWithinRoot(root, "/etc/passwd")).toThrow(/must be relative/i);

    const gradlewPath = path.join(root, "android", "gradlew");
    fs.symlinkSync(path.join(outside, "evil.sh"), gradlewPath);
    expect(() => resolveSafeGradlewPath(root, path.join(root, "android"))).toThrow(/escapes repository containment/i);

    fs.unlinkSync(gradlewPath);
    fs.writeFileSync(gradlewPath, "#!/bin/sh\nexit 0\n", { mode: 0o644 });
    expect(() => resolveSafeGradlewPath(root, path.join(root, "android"))).toThrow(/not executable/i);

    fs.chmodSync(gradlewPath, 0o755);
    expect(resolveSafeGradlewPath(root, path.join(root, "android"))).toBe(fs.realpathSync(gradlewPath));
  });

  it("resolves Cargo workspace package names, targets, compiled artifacts, and pytest PYTHONPYCACHEPREFIX env", () => {
    const root = makeProject({
      "Cargo.toml": '[workspace]\nmembers = ["crates/my-worker", "crates/api"]\ndefault-members = ["crates/api"]\n',
      "crates/my-worker/Cargo.toml": '[package]\nname = "my-worker"\nversion = "0.1.0"\n',
      "crates/my-worker/tests/flow.rs": "#[test]\nfn test_flow() {}\n",
      "crates/my-worker/src/lib.rs": "pub fn run() {}\n",
      "crates/api/Cargo.toml": '[package]\nname = "api"\nversion = "0.1.0"\n',
      "crates/api/tests/http.rs": "#[test]\nfn test_http() {}\n",
    });

    expect(readCargoManifestPackageName(path.join(root, "crates/my-worker/Cargo.toml"))).toBe("my-worker");

    const workerTest = resolveCargoFileTarget(root, root, "", "crates/my-worker/tests/flow.rs", [], "spec");
    expect(workerTest.packageName).toBe("my-worker");
    expect(workerTest.targetKind).toBe("test");
    expect(workerTest.testTargetName).toBe("flow");

    const workerLib = resolveCargoFileTarget(root, root, "", "crates/my-worker/src/lib.rs", [], "spec");
    expect(workerLib.packageName).toBe("my-worker");
    expect(workerLib.targetKind).toBe("lib");

    const artifacts = parseCargoArtifactExecutables([
      JSON.stringify({
        reason: "compiler-artifact",
        target: { kind: ["test"], name: "flow", src_path: "/tmp/crates/my-worker/tests/flow.rs" },
        profile: { test: true },
        executable: "/tmp/target/debug/deps/flow-1234",
      }),
      JSON.stringify({
        reason: "compiler-artifact",
        target: { kind: ["lib"], name: "my_worker", src_path: "/tmp/crates/my-worker/src/lib.rs" },
        profile: { test: false },
        executable: null,
      }),
    ].join("\n"));
    expect(artifacts).toHaveLength(1);
    expect(artifacts[0]).toMatchObject({ executable: "/tmp/target/debug/deps/flow-1234", targetName: "flow" });

    const nextestPrefixed = parseCargoNextestJson(
      JSON.stringify({ type: "test", event: "ok", name: "my-worker::flow$test_flow", exec_time: 0.005 }),
    );
    expect(nextestPrefixed[0]).toMatchObject({ fullName: "test_flow", title: "test_flow", status: "passed" });

    const pyEnv = buildQaPytestEnv(root);
    expect(pyEnv.PYTHONPYCACHEPREFIX).toBe(path.join(root, ".spec-cache", "pycache"));
    expect(pyEnv.PYTHONDONTWRITEBYTECODE).toBeUndefined();
  });
});

describe("qa/stories & qa/cache polyglot discovery and import closures", () => {
  it("discovers polyglot codeDirs, strips owner prefixes by longest match, and classifies runnable tests", () => {
    const root = makeProject({
      "vibestack.json": JSON.stringify({
        spec: { owners: { api: { dir: "crates/api", lang: "rust" }, vault: { dir: "contracts", lang: "solidity" } } },
      }),
      "Cargo.toml": '[workspace]\nmembers = ["crates/*"]\n',
      "crates/api/Cargo.toml": '[package]\nname = "api"\nversion = "0.1.0"\n',
      "contracts/foundry.toml": '[profile.default]\nsrc = "src"\n',
      "ml/pyproject.toml": '[project]\nname = "ml"\n',
      "ios/Package.swift": "// swift-tools-version: 5.9\n",
      "android/settings.gradle.kts": 'include(":app")\n',
      "android/app/build.gradle.kts": "",
    });

    const dirs = discoverCodeDirs(root);
    expect(dirs).toContain("crates/api/");
    expect(dirs).toContain("contracts/");
    expect(dirs).toContain("ml/");
    expect(dirs).toContain("ios/");
    expect(dirs).toContain("android/");

    expect(stripLeadingCodeDir("crates/api/tests/auth.rs", dirs)).toBe("tests/auth.rs");
    expect(stripLeadingCodeDir("contracts/test/Vault.t.sol", dirs)).toBe("test/Vault.t.sol");

    expect(isRunnableTestPath("crates/api/tests/auth.rs", dirs)).toBe(true);
    expect(isRunnableTestPath("crates/api/src/driver_vault.rs", dirs)).toBe(false);
    expect(isRunnableTestPath("ml/tests/test_predict.py", dirs)).toBe(true);
    expect(isRunnableTestPath("ml/tests/predict_test.py", dirs)).toBe(true);
    expect(isRunnableTestPath("contracts/test/Vault.t.sol", dirs)).toBe(true);
    expect(isRunnableTestPath("contracts/test/gen/VaultConformanceBase.t.sol", dirs)).toBe(false);
    expect(isRunnableTestPath("ios/Tests/AppTests.swift", dirs)).toBe(true);
    expect(isRunnableTestPath("android/app/src/test/kotlin/AppTest.kt", dirs)).toBe(true);
  });

  it("extracts direct imports across Rust, Python, Solidity (with remappings), Swift, and Kotlin and hashes polyglot locks", () => {
    const root = makeProject({
      "Cargo.toml": '[package]\nname = "my-crate"\nversion = "0.1.0"\n',
      "Cargo.lock": "# lock v1\n",
      "src/lib.rs": "pub mod math;\n",
      "src/math.rs": "pub fn add(a: i32, b: i32) -> i32 { a + b }\n",
      "tests/calc.rs": "use my_crate::math::add;\n",
      "pyapp/pyproject.toml": '[project]\nname = "pyapp"\n',
      "pyapp/uv.lock": "version = 1\n",
      "pyapp/src/pkg/__init__.py": "",
      "pyapp/src/pkg/core.py": "from .helper import inc\n",
      "pyapp/src/pkg/helper.py": "def inc(x): return x + 1\n",
      "pyapp/tests/test_core.py": "from pkg.core import inc\n",
      "evm/foundry.toml": '[profile.default]\nsrc = "src"\n',
      "evm/remappings.txt": "@vault/=src/\n",
      "evm/src/Vault.sol": "contract Vault {}\n",
      "evm/test/Vault.t.sol": 'import {Vault} from "@vault/Vault.sol";\n',
      "ios/Package.swift": "// swift-tools-version: 5.9\n",
      "ios/Sources/Core/Counter.swift": "struct Counter {}\n",
      "ios/Tests/CoreTests/CounterTests.swift": "final class CounterTests {}\n",
      "android/build.gradle.kts": "",
      "android/src/main/kotlin/Counter.kt": "class Counter\n",
      "android/src/test/kotlin/CounterTest.kt": "class CounterTest\n",
      "spec/index.md": [
        "# Polyglot App",
        "",
        "## Story: Add numbers",
        "",
        "Adds two integers.",
      ].join("\n"),
    });

    const realRoot = fs.realpathSync(root);

    const rsLib = extractDirectImports(realRoot, path.join(realRoot, "src/lib.rs"), "pub mod math;\n");
    expect(rsLib.files).toEqual(["src/math.rs"]);
    const rsTest = extractDirectImports(realRoot, path.join(realRoot, "tests/calc.rs"), "use my_crate::math::add;\n");
    expect(rsTest.files).toEqual(["src/lib.rs", "src/math.rs"]);

    const pyCore = extractDirectImports(realRoot, path.join(realRoot, "pyapp/src/pkg/core.py"), "from .helper import inc\n");
    expect(pyCore.files).toEqual(["pyapp/src/pkg/helper.py"]);
    const pyTest = extractDirectImports(realRoot, path.join(realRoot, "pyapp/tests/test_core.py"), "from pkg.core import inc\n");
    expect(pyTest.files).toEqual(["pyapp/src/pkg/core.py"]);

    const solTest = extractDirectImports(realRoot, path.join(realRoot, "evm/test/Vault.t.sol"), 'import {Vault} from "@vault/Vault.sol";\n');
    expect(solTest.files).toEqual(["evm/src/Vault.sol"]);

    const swiftTest = extractDirectImports(realRoot, path.join(realRoot, "ios/Tests/CoreTests/CounterTests.swift"), "");
    expect(swiftTest.files).toEqual(["ios/Sources/Core/Counter.swift"]);

    const ktTest = extractDirectImports(realRoot, path.join(realRoot, "android/src/test/kotlin/CounterTest.kt"), "");
    expect(ktTest.files).toEqual(["android/src/main/kotlin/Counter.kt"]);

    // Verify QA schema v1 + index v2 + Cargo.lock invalidation
    expect(QA_SCHEMA_VERSION).toBe(1);
    expect(QA_INDEX_VERSION).toBe(2);

    fs.writeFileSync(
      path.join(root, "tests/calc.rs"),
      `// ${cite("spec/index.md", "Story: Add numbers")}\nuse my_crate::math::add;\n`,
      "utf8",
    );
    const stories = discoverStories(root);
    expect(stories).toHaveLength(1);
    expect(stories[0]!.testFiles).toEqual(["tests/calc.rs"]);

    const fp1 = computeStoryFingerprint(root, stories[0]!);
    expect(fp1.closureFiles).toContain("src/math.rs");
    expect(fp1.trackedFiles).toContain("Cargo.toml");
    expect(fp1.trackedFiles).toContain("Cargo.lock");

    fs.writeFileSync(path.join(root, "Cargo.lock"), "# lock v2\n", "utf8");
    const fp2 = computeStoryFingerprint(root, stories[0]!);
    expect(fp2.fingerprint).not.toBe(fp1.fingerprint);

    const plan = planQa(root);
    expect(plan.stories).toHaveLength(1);
    const rawIndex = JSON.parse(fs.readFileSync(path.join(root, QA_INDEX_FILE), "utf8")) as { version: number };
    expect(rawIndex.version).toBe(2);
  });
});

describe("qa/runners live execution (pytest, cargo, forge) & injection safety", () => {
  const hasPytest = Boolean(onPath("pytest"));
  const hasCargo = Boolean(onPath("cargo"));
  const hasForge = Boolean(onPath("forge"));

  it.skipIf(!hasPytest)("executes live pytest stories via runQaCommand with surgical filtering, caching, and injection safety", async () => {
    const markerFile = path.join(os.tmpdir(), `vibestack-inj-${process.pid}-${Date.now()}`);
    const maliciousTitle = `Story: Safe; touch ${markerFile}; $(id)`;
    const root = makeProject({
      "pyproject.toml": '[project]\nname = "calc"\nversion = "0.1.0"\n',
      "spec/index.md": [
        "# Calc",
        "",
        `## ${maliciousTitle}`,
        "",
        "Adds numbers safely.",
        "",
        "## Story: Failing subtract",
        "",
        "Fails intentionally for evidence check.",
      ].join("\n"),
      "src/calc.py": "def add(a, b):\n    return a + b\n",
      "tests/test_calc.py": [
        "import sys, os",
        'sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "src"))',
        "from calc import add",
        "",
        `# ${cite("spec/index.md", maliciousTitle)}`,
        "def test_add_safe():",
        "    assert add(2, 3) == 5",
        "",
        `# ${cite("spec/index.md", "Story: Failing subtract")}`,
        "def test_sub_fail():",
        "    assert 1 == 2",
      ].join("\n"),
    });

    // Run only the passing story with a shell-metacharacter title (surgical -k skips test_sub_fail!)
    let stdout = "";
    const code1 = await runQaCommand(
      ["run", "--story", "Safe", "--json"],
      root,
      { stdout: (s) => { stdout += s; }, stderr: () => {} },
    );
    expect(code1).toBe(0);
    expect(fs.existsSync(markerFile)).toBe(false);

    const res1 = JSON.parse(stdout) as { ok: boolean; recorded: Array<{ status: string }> };
    expect(res1.ok).toBe(true);
    expect(res1.recorded).toHaveLength(1);
    expect(res1.recorded[0]!.status).toBe("pass");

    // Existing v1 receipts schema preserved
    const receipts = readQaReceipts(root);
    expect(receipts.version).toBe(1);
    expect(fs.existsSync(path.join(root, QA_RECEIPTS_FILE))).toBe(true);

    // Second run on same story hits cache (skipped)
    let stdout2 = "";
    const code2 = await runQaCommand(
      ["run", "--story", "Safe", "--changed", "--json"],
      root,
      { stdout: (s) => { stdout2 += s; }, stderr: () => {} },
    );
    expect(code2).toBe(0);
    expect((JSON.parse(stdout2) as { skipped: boolean }).skipped).toBe(true);
  }, 30_000);

  it.skipIf(!hasCargo)("executes live cargo tests via runQaCommand and records v1 receipts", async () => {
    const root = makeProject({
      "Cargo.toml": [
        "[package]",
        'name = "qa_demo_crate"',
        'version = "0.1.0"',
        'edition = "2021"',
      ].join("\n"),
      "spec/index.md": [
        "# Rust Demo",
        "",
        "## Story: Compute sum",
        "",
        "Adds two u64 values.",
      ].join("\n"),
      "src/lib.rs": "pub fn sum(a: u64, b: u64) -> u64 { a + b }\n",
      "tests/sum_test.rs": [
        `// ${cite("spec/index.md", "Story: Compute sum")}`,
        "#[test]",
        "fn test_sum_works() {",
        "    assert_eq!(qa_demo_crate::sum(20, 22), 42);",
        "}",
      ].join("\n"),
    });

    async function runChangedQaJson(root: string): Promise<{ ok: boolean; ranTestFiles: string[]; recorded: Array<{ status: string }> }> {
      let stdout = "";
      const code = await runQaCommand(
        ["run", "--changed", "--json"],
        root,
        { stdout: (s) => { stdout += s; }, stderr: () => {} },
      );
      expect(code).toBe(0);
      return JSON.parse(stdout) as { ok: boolean; ranTestFiles: string[]; recorded: Array<{ status: string }> };
    }

    const payload = await runChangedQaJson(root);
    expect(payload.ok).toBe(true);
    expect(payload.ranTestFiles).toEqual(["tests/sum_test.rs"]);
    expect(payload.recorded[0]!.status).toBe("pass");
  }, 60_000);

  it.skipIf(!hasCargo)("batches multi-file cargo workspace tests with -p <crate> including crates outside default-members", async () => {
    const root = makeProject({
      "Cargo.toml": [
        "[workspace]",
        'members = ["crates/alpha", "crates/beta-worker"]',
        'default-members = ["crates/alpha"]',
        'resolver = "2"',
      ].join("\n"),
      "crates/alpha/Cargo.toml": '[package]\nname = "alpha"\nversion = "0.1.0"\nedition = "2021"\n',
      "crates/alpha/src/lib.rs": "pub fn double(x: u64) -> u64 { x * 2 }\n",
      "crates/alpha/tests/first.rs": [
        `// ${cite("spec/index.md", "Story: Alpha first")}`,
        "#[test]",
        "fn test_first_ok() { assert_eq!(alpha::double(3), 6); }",
      ].join("\n"),
      "crates/alpha/tests/second.rs": [
        `// ${cite("spec/index.md", "Story: Alpha second")}`,
        "#[test]",
        "fn test_second_ok() { assert_eq!(alpha::double(5), 10); }",
      ].join("\n"),
      "crates/beta-worker/Cargo.toml": '[package]\nname = "beta-worker"\nversion = "0.1.0"\nedition = "2021"\n',
      "crates/beta-worker/src/lib.rs": "pub fn triple(x: u64) -> u64 { x * 3 }\n",
      "crates/beta-worker/tests/worker_flow.rs": [
        `// ${cite("spec/index.md", "Story: Beta worker")}`,
        "#[test]",
        "fn test_beta_ok() { assert_eq!(beta_worker::triple(4), 12); }",
      ].join("\n"),
      "spec/index.md": [
        "# Workspace Demo",
        "",
        "## Story: Alpha first",
        "First alpha story.",
        "",
        "## Story: Alpha second",
        "Second alpha story.",
        "",
        "## Story: Beta worker",
        "Worker story outside default-members.",
      ].join("\n"),
    });

    let stdout = "";
    const code = await runQaCommand(
      ["run", "--all", "--json"],
      root,
      { stdout: (s) => { stdout += s; }, stderr: () => {} },
    );
    expect(code).toBe(0);
    const payload = JSON.parse(stdout) as { ok: boolean; ranTestFiles: string[]; recorded: Array<{ status: string }> };
    expect(payload.ok).toBe(true);
    expect([...payload.ranTestFiles].sort()).toEqual([
      "crates/alpha/tests/first.rs",
      "crates/alpha/tests/second.rs",
      "crates/beta-worker/tests/worker_flow.rs",
    ]);
    expect(payload.recorded).toHaveLength(3);
    expect(payload.recorded.every((r) => r.status === "pass")).toBe(true);
  }, 60_000);

  it.skipIf(!hasForge)("executes live forge tests via runQaCommand on a standalone Solidity contract", async () => {
    const root = makeProject({
      "foundry.toml": '[profile.default]\nsrc = "src"\ntest = "test"\nout = "out"\nlibs = []\n',
      "spec/index.md": [
        "# Vault",
        "",
        "## Story: Increment counter",
        "",
        "Increment increases count by 1.",
      ].join("\n"),
      "src/Counter.sol": [
        "// SPDX-License-Identifier: MIT",
        "pragma solidity ^0.8.20;",
        "contract Counter {",
        "    uint256 public count;",
        "    function inc() external { count += 1; }",
        "}",
      ].join("\n"),
      "test/Counter.t.sol": [
        "// SPDX-License-Identifier: MIT",
        "pragma solidity ^0.8.20;",
        'import {Counter} from "../src/Counter.sol";',
        "contract CounterTest {",
        `    // ${cite("spec/index.md", "Story: Increment counter")}`,
        "    function testIncrement() public {",
        "        Counter c = new Counter();",
        "        c.inc();",
        "        assert(c.count() == 1);",
        "    }",
        "}",
      ].join("\n"),
    });

    let stdout = "";
    expect(await runQaCommand(["run", "--changed", "--json"], root, { stdout: (s) => { stdout += s; }, stderr: () => {} })).toBe(0);
    const payload = JSON.parse(stdout) as { ok: boolean; ranTestFiles: string[]; recorded: Array<{ status: string }> };
    expect(payload.ok).toBe(true);
    expect(payload.ranTestFiles).toEqual(["test/Counter.t.sol"]);
    expect(payload.recorded[0]!.status).toBe("pass");
  }, 60_000);
});

describe("qa runner timeout", () => {
  const grandchildScript = "setTimeout(() => {}, 8000)";
  const childScript = (prelude: string, tail: string, detachedGrandchild = false): string =>
    `${prelude} const { spawn } = require("node:child_process");`
    + ` const g = spawn(process.execPath, ["-e", ${JSON.stringify(grandchildScript)}], { stdio: "inherit"${detachedGrandchild ? ", detached: true" : ""} });`
    + ` console.log(g.pid); ${tail}`;
  const alive = (pid: number): boolean => {
    try { process.kill(pid, 0); return true; } catch { return false; }
  };
  const waitDead = async (pid: number): Promise<boolean> => {
    for (let i = 0; i < 50 && alive(pid); i++) await new Promise((r) => setTimeout(r, 20));
    return !alive(pid);
  };
  const runForm = async (script: string, timeoutMs: number) => {
    const started = Date.now();
    const result = await spawnSafe(process.execPath, ["-e", script], os.tmpdir(), undefined, {
      timeoutMs,
      maxOutputChars: 64 * 1024,
      killGraceMs: 300,
    });
    return { result, elapsedMs: Date.now() - started, grandchildPid: Number(result.stdout.trim().split("\n")[0]) };
  };

  it("ends the whole process group when the child exits on SIGTERM but a descendant holds the pipes", async () => {
    const { result, elapsedMs, grandchildPid } = await runForm(childScript("", "setTimeout(() => {}, 8000);"), 300);
    expect(result.timedOut).toBe(true);
    expect(elapsedMs).toBeLessThan(4000);
    if (process.platform !== "win32") expect(await waitDead(grandchildPid)).toBe(true);
  }, 20_000);

  it("ends the whole process group when the child ignores SIGTERM", async () => {
    const { result, elapsedMs, grandchildPid } = await runForm(
      childScript('process.on("SIGTERM", () => {});', "setTimeout(() => {}, 8000);"),
      300,
    );
    expect(result.timedOut).toBe(true);
    expect(elapsedMs).toBeLessThan(4000);
    if (process.platform !== "win32") expect(await waitDead(grandchildPid)).toBe(true);
  }, 20_000);

  it("still settles at the timeout when a descendant escaped the group and holds the pipes", async () => {
    const { result, elapsedMs, grandchildPid } = await runForm(childScript("", "setTimeout(() => {}, 8000);", true), 300);
    try {
      expect(result.timedOut).toBe(true);
      expect(elapsedMs).toBeLessThan(4000);
    } finally {
      try { process.kill(grandchildPid, "SIGKILL"); } catch { /* already gone */ }
    }
  }, 20_000);

  it("settles after the child exits even when a descendant keeps the pipes open", async () => {
    const { result, elapsedMs, grandchildPid } = await runForm(childScript("", "process.exit(0);"), 10_000);
    expect(result.timedOut).toBe(false);
    expect(result.exitCode).toBe(0);
    expect(elapsedMs).toBeLessThan(4000);
    if (process.platform !== "win32") expect(await waitDead(grandchildPid)).toBe(true);
  }, 20_000);

  it("ends a SIGTERM-ignoring descendant when the parent is interrupted", async () => {
    if (process.platform === "win32") return;
    const pidFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "qa-parent-signal-")), "grandchild.pid");
    const grandchild = `process.on("SIGTERM", () => {});`
      + ` require("node:fs").writeFileSync(${JSON.stringify(pidFile)}, String(process.pid));`
      + " setTimeout(() => {}, 8000);";
    const child = `const { spawn } = require("node:child_process");`
      + ` spawn(process.execPath, ["-e", ${JSON.stringify(grandchild)}], { stdio: "inherit" });`
      + " setTimeout(() => {}, 8000);";
    const runnersUrl = new URL("../runners.ts", import.meta.url).href;
    const parent = `import { spawnSafe } from ${JSON.stringify(runnersUrl)};`
      + ` await spawnSafe(process.execPath, ["-e", ${JSON.stringify(child)}], ${JSON.stringify(os.tmpdir())}, undefined,`
      + " { timeoutMs: 30_000, maxOutputChars: 64 * 1024, killGraceMs: 300 });";
    const helper = spawn(process.execPath, ["--input-type=module", "-e", parent], { stdio: ["ignore", "pipe", "pipe"] });
    let helperStderr = "";
    helper.stderr.on("data", (chunk: Buffer) => { helperStderr += chunk.toString("utf8"); });
    const exited = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>((resolve) => {
      helper.once("exit", (code, signal) => resolve({ code, signal }));
    });
    let grandchildPid = 0;
    try {
      for (let i = 0; i < 250 && !grandchildPid; i++) {
        if (fs.existsSync(pidFile)) grandchildPid = Number(fs.readFileSync(pidFile, "utf8"));
        else await new Promise((r) => setTimeout(r, 20));
      }
      expect(grandchildPid, helperStderr).toBeGreaterThan(0);
      expect(alive(grandchildPid)).toBe(true);
      helper.kill("SIGINT");
      const { signal } = await exited;
      expect(signal).toBe("SIGINT");
      expect(await waitDead(grandchildPid)).toBe(true);
    } finally {
      try { helper.kill("SIGKILL"); } catch { /* already gone */ }
      if (grandchildPid) {
        try { process.kill(grandchildPid, "SIGKILL"); } catch { /* already gone */ }
      }
    }
  }, 20_000);

  it("returns a quick command's output and exit code unchanged", async () => {
    const limited = await spawnSafe(process.execPath, ["-e", 'console.log("ok")'], os.tmpdir(), undefined, {
      timeoutMs: 10_000,
      maxOutputChars: 64 * 1024,
      killGraceMs: 300,
    });
    expect(limited).toMatchObject({ exitCode: 0, timedOut: false, stdout: "ok\n" });
    const unlimited = await spawnSafe(process.execPath, ["-e", 'console.log("ok")'], os.tmpdir());
    expect(unlimited).toMatchObject({ exitCode: 0, timedOut: false, stdout: "ok\n" });
  }, 20_000);
});
