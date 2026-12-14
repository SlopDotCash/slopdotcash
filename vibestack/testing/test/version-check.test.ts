import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import js from "@eslint/js";
import { ESLint } from "eslint";
import tseslint from "typescript-eslint";
import { afterAll, describe, expect, it } from "vitest";
import { checkAlchemy, checkVibestackVersion } from "../../doctor.ts";
import { auditExternalServices, createEmulatorServer } from "../../emulate/index.ts";
import { vibestackConfig } from "../../eslint.ts";
import { emitDafnyBundle } from "../../gen/dafny.ts";
import { compileSpecMarkdown } from "../../targets/test/_helpers.ts";
import { bumpVibestackSpec, upgradeProject } from "../../upgrade.ts";
import {
  classifyVersionDrift,
  compareSemver,
  detectProjectVibestack,
  parseSemver,
  readVersionCache,
  resolveLatestVersionSync,
  shouldSkipVersionCheck,
  writeVersionCache,
} from "../../version-check.ts";

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function writeFile(filePath: string, content: string): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, "utf8");
}

function writeJson(filePath: string, value: unknown): void {
  writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`);
}

afterAll(() => {
  for (const dir of tempDirs) fs.rmSync(dir, { recursive: true, force: true });
});

describe("version-check semver, cache, and project detection", () => {
  it("classifies minor/point drift as minor-or-patch, major drift as major, and moving /latest/ URLs", () => {
    expect(compareSemver(parseSemver("0.3.5")!, parseSemver("0.3.8")!)).toBe(-1);
    expect(compareSemver(parseSemver("0.3.8-alpha.1")!, parseSemver("0.3.8")!)).toBe(-1);
    expect(compareSemver(parseSemver("0.3.8")!, parseSemver("0.3.8")!)).toBe(0);
    expect(parseSemver("01.02.03")).toBeUndefined();
    expect(parseSemver("1.0.0-alpha..1")).toBeUndefined();
    expect(parseSemver("1.0.0-alpha.01")).toBeUndefined();
    expect(parseSemver("1.0.0+build..1")).toBeUndefined();
    expect(parseSemver("v1.0.0-alpha.1+build.01")?.raw).toBe("1.0.0-alpha.1");
    const huge = (prerelease: string) => ({ major: 1, minor: 0, patch: 0, prerelease, raw: `1.0.0-${prerelease}` });
    expect(compareSemver(huge("alpha.9007199254740993"), huge("alpha.9007199254740992"))).toBe(1);
    expect(compareSemver(huge("alpha.9007199254740992"), huge("alpha.9007199254740993"))).toBe(-1);
    expect(compareSemver(huge("alpha.01"), huge("alpha.1"))).toBe(0);

    expect(classifyVersionDrift("0.3.5", "0.3.8")).toBe("minor-or-patch");
    expect(classifyVersionDrift("0.3.8", "0.4.0")).toBe("minor-or-patch");
    expect(classifyVersionDrift("0.3.8", "0.4.0", { zeroVerMajor: true })).toBe("major");
    expect(classifyVersionDrift("0.3.8", "1.0.0")).toBe("major");
    expect(classifyVersionDrift("0.3.8", "1.0.0", { allowMajor: 0 })).toBe("ok");
    expect(classifyVersionDrift("1.2.3", "1.2.5")).toBe("minor-or-patch");
    expect(classifyVersionDrift("1.2.3", "1.4.0")).toBe("minor-or-patch");
    expect(classifyVersionDrift("1.4.0", "2.0.0")).toBe("major");
    expect(classifyVersionDrift("0.3.8", "0.3.8")).toBe("ok");
    expect(classifyVersionDrift("0.4.0", "0.3.8")).toBe("ok");
    expect(classifyVersionDrift("0.3.0", "0.3.8", { movingLatestUrl: true })).toBe("moving-latest-url");
    expect(classifyVersionDrift("0.3.8", "0.3.8", { movingLatestUrl: true })).toBe("moving-latest-url");
  });

  it("detects installed, moving-URL, local-link, vendored, and authoring repos accurately", () => {
    const installed = makeTempDir("vs-ver-installed-");
    writeJson(path.join(installed, "package.json"), {
      name: "demo-app",
      devDependencies: { vibestack: "https://github.com/lalalune/vibestack/releases/download/v0.3.5/vibestack-0.3.5.tgz" },
    });
    writeJson(path.join(installed, "node_modules/vibestack/package.json"), { name: "vibestack", version: "0.3.5" });
    expect(detectProjectVibestack(installed)).toMatchObject({
      mode: "installed",
      version: "0.3.5",
      isLocalLink: false,
      movingLatestUrl: false,
    });

    const moving = makeTempDir("vs-ver-moving-");
    writeJson(path.join(moving, "package.json"), {
      name: "moving-app",
      devDependencies: { vibestack: "https://github.com/lalalune/vibestack/releases/latest/download/vibestack.tgz" },
    });
    writeJson(path.join(moving, "node_modules/vibestack/package.json"), { name: "vibestack", version: "0.3.0" });
    expect(detectProjectVibestack(moving)).toMatchObject({
      mode: "installed",
      version: "0.3.0",
      movingLatestUrl: true,
    });

    const linked = makeTempDir("vs-ver-link-");
    writeJson(path.join(linked, "package.json"), {
      name: "local-app",
      devDependencies: { vibestack: "file:../vibestack/packages/vibestack" },
    });
    writeJson(path.join(linked, "node_modules/vibestack/package.json"), { name: "vibestack", version: "0.3.5" });
    expect(detectProjectVibestack(linked).isLocalLink).toBe(true);

    const vendored = makeTempDir("vs-ver-vendored-");
    writeJson(path.join(vendored, "package.json"), { name: "vibestack", version: "0.1.0" });
    writeFile(path.join(vendored, "vibestack/spec.ts"), "export {};\n");
    writeJson(path.join(vendored, ".agents/.vibestack-manifest.json"), { version: "0.3.5", files: {} });
    expect(detectProjectVibestack(vendored)).toMatchObject({
      mode: "vendored",
      version: "0.3.5",
    });

    const authoring = makeTempDir("vs-ver-authoring-");
    writeJson(path.join(authoring, "packages/vibestack/package.json"), { name: "vibestack", version: "0.3.8" });
    expect(detectProjectVibestack(authoring).mode).toBe("authoring");

    const bomCatalog = makeTempDir("vs-ver-bom-catalog-");
    writeJson(path.join(bomCatalog, "package.json"), {
      name: "bom-app",
      devDependencies: { vibestack: "catalog:" },
    });
    writeFile(path.join(bomCatalog, "pnpm-workspace.yaml"), "\uFEFFcatalog:\n  vibestack: 1.2.3\n");
    expect(detectProjectVibestack(bomCatalog).specifier).toBe("1.2.3");

    const bomPackage = makeTempDir("vs-ver-bom-package-");
    writeFile(
      path.join(bomPackage, "package.json"),
      "\uFEFF{\"name\":\"bom-app\",\"devDependencies\":{\"vibestack\":\"1.2.3\"}}\n",
    );
    expect(detectProjectVibestack(bomPackage).specifier).toBe("1.2.3");
  });

  it("resolves the vibestack pin of catalogs.default and named catalogs, and bumps it there", () => {
    const latest = "https://github.com/lalalune/vibestack/releases/latest/download/vibestack.tgz";
    const forms: Array<[string, string]> = [
      ["catalog:", `catalogs:\n  default:\n    vibestack: ${latest}\n`],
      ["catalog:default", `catalogs:\n  default:\n    vibestack: '${latest}'\n`],
      ["catalog:tools", `catalogs:\n  other:\n    vibestack: 9.9.9\n  tools:\n    vibestack: "${latest}"\n`],
    ];
    for (const [ref, workspace] of forms) {
      const dir = makeTempDir("vs-ver-catalog-forms-");
      writeJson(path.join(dir, "package.json"), { name: "catalog-app", devDependencies: { vibestack: ref } });
      writeFile(path.join(dir, "pnpm-workspace.yaml"), workspace);
      writeJson(path.join(dir, "node_modules/vibestack/package.json"), { name: "vibestack", version: "1.0.0" });
      expect(detectProjectVibestack(dir)).toMatchObject({ specifier: latest, movingLatestUrl: true });
    }

    const missing = makeTempDir("vs-ver-catalog-missing-");
    writeJson(path.join(missing, "package.json"), { name: "catalog-app", devDependencies: { vibestack: "catalog:tools" } });
    writeFile(path.join(missing, "pnpm-workspace.yaml"), `catalogs:\n  other:\n    vibestack: ${latest}\n`);
    writeJson(path.join(missing, "node_modules/vibestack/package.json"), { name: "vibestack", version: "1.0.0" });
    expect(detectProjectVibestack(missing)).toMatchObject({ specifier: "catalog:tools", movingLatestUrl: false });

    const bumpedDefault = makeTempDir("vs-ver-catalog-bump-");
    writeJson(path.join(bumpedDefault, "package.json"), { name: "catalog-app", devDependencies: { vibestack: "catalog:" } });
    writeFile(path.join(bumpedDefault, "pnpm-workspace.yaml"), "catalogs:\n  default:\n    vibestack: ^1.0.0\n    effect: 3.0.0\n");
    expect(bumpVibestackSpec(bumpedDefault, "^2.0.0", false)).toEqual(["pnpm-workspace.yaml catalogs.default.vibestack -> ^2.0.0"]);
    expect(fs.readFileSync(path.join(bumpedDefault, "pnpm-workspace.yaml"), "utf8")).toContain("vibestack: ^2.0.0");
    expect(JSON.parse(fs.readFileSync(path.join(bumpedDefault, "package.json"), "utf8")).devDependencies.vibestack).toBe("catalog:");

    const bumpedNamed = makeTempDir("vs-ver-catalog-bump-named-");
    writeJson(path.join(bumpedNamed, "package.json"), { name: "catalog-app", devDependencies: { vibestack: "catalog:tools" } });
    writeFile(path.join(bumpedNamed, "pnpm-workspace.yaml"), "catalogs:\n  tools:\n    vibestack: ^1.0.0\n");
    expect(bumpVibestackSpec(bumpedNamed, "^2.0.0", false)).toEqual(["pnpm-workspace.yaml catalogs.tools.vibestack -> ^2.0.0"]);
    expect(fs.readFileSync(path.join(bumpedNamed, "pnpm-workspace.yaml"), "utf8")).toContain("vibestack: ^2.0.0");
    expect(JSON.parse(fs.readFileSync(path.join(bumpedNamed, "package.json"), "utf8")).devDependencies.vibestack).toBe("catalog:tools");

    const mixed = makeTempDir("vs-ver-catalog-bump-mixed-");
    writeJson(path.join(mixed, "package.json"), { name: "catalog-app", devDependencies: { vibestack: "catalog:tools" } });
    writeJson(path.join(mixed, "packages/app/package.json"), { name: "app", devDependencies: { vibestack: "catalog:" } });
    writeFile(path.join(mixed, "pnpm-workspace.yaml"), "catalog:\n  vibestack: ^1.0.0\ncatalogs:\n  default:\n    vibestack: ^1.0.1\n  tools:\n    vibestack: ^1.0.0\n  other:\n    vibestack: 9.9.9\n");
    expect(bumpVibestackSpec(mixed, "^2.0.0", false)).toEqual([
      "pnpm-workspace.yaml catalogs.tools.vibestack -> ^2.0.0",
      "pnpm-workspace.yaml catalog.vibestack -> ^2.0.0",
      "pnpm-workspace.yaml catalogs.default.vibestack -> ^2.0.0",
    ]);
    const mixedWorkspace = fs.readFileSync(path.join(mixed, "pnpm-workspace.yaml"), "utf8");
    expect(mixedWorkspace).not.toContain("^1.0.");
    expect(mixedWorkspace.match(/vibestack: \^2\.0\.0/g)).toHaveLength(3);
    expect(mixedWorkspace).toContain("vibestack: 9.9.9");
    expect(JSON.parse(fs.readFileSync(path.join(mixed, "packages/app/package.json"), "utf8")).devDependencies.vibestack).toBe("catalog:");

    const directRoot = makeTempDir("vs-ver-catalog-bump-direct-root-");
    writeJson(path.join(directRoot, "package.json"), { name: "catalog-app", devDependencies: { vibestack: "^1.0.0" } });
    writeJson(path.join(directRoot, "packages/app/package.json"), { name: "app", devDependencies: { vibestack: "catalog:tools" } });
    writeFile(path.join(directRoot, "pnpm-workspace.yaml"), "catalogs:\n  tools:\n    vibestack: ^1.0.0\n");
    expect(bumpVibestackSpec(directRoot, "^2.0.0", false)).toEqual([
      "pnpm-workspace.yaml catalogs.tools.vibestack -> ^2.0.0",
      "package.json devDependencies.vibestack -> ^2.0.0",
    ]);
    expect(fs.readFileSync(path.join(directRoot, "pnpm-workspace.yaml"), "utf8")).toContain("vibestack: ^2.0.0");
    expect(JSON.parse(fs.readFileSync(path.join(directRoot, "package.json"), "utf8")).devDependencies.vibestack).toBe("^2.0.0");
    expect(JSON.parse(fs.readFileSync(path.join(directRoot, "packages/app/package.json"), "utf8")).devDependencies.vibestack).toBe("catalog:tools");

    const removed = makeTempDir("vs-ver-catalog-remove-");
    writeJson(path.join(removed, "package.json"), { name: "catalog-app", devDependencies: { vibestack: "catalog:" } });
    writeFile(path.join(removed, "pnpm-workspace.yaml"), "catalogs:\n  default:\n    vibestack: ^1.0.0\n  tools:\n    effect: 3.0.0\n");
    const tarball = "https://github.com/lalalune/vibestack/releases/download/v2.0.0/vibestack-2.0.0.tgz";
    bumpVibestackSpec(removed, tarball, false);
    const workspaceAfter = fs.readFileSync(path.join(removed, "pnpm-workspace.yaml"), "utf8");
    expect(workspaceAfter).not.toContain("vibestack");
    expect(workspaceAfter).not.toContain("default:");
    expect(workspaceAfter).toContain("tools:");
    expect(JSON.parse(fs.readFileSync(path.join(removed, "package.json"), "utf8")).devDependencies.vibestack).toBe(tarball);

    const removedMixed = makeTempDir("vs-ver-catalog-remove-mixed-");
    writeJson(path.join(removedMixed, "package.json"), { name: "catalog-app", devDependencies: { vibestack: "catalog:tools" } });
    writeJson(path.join(removedMixed, "packages/app/package.json"), { name: "app", devDependencies: { vibestack: "catalog:" } });
    writeFile(path.join(removedMixed, "pnpm-workspace.yaml"), "catalog:\n  vibestack: ^1.0.0\ncatalogs:\n  tools:\n    vibestack: ^1.0.0\n  other:\n    vibestack: 9.9.9\n");
    bumpVibestackSpec(removedMixed, tarball, false);
    const removedMixedWorkspace = fs.readFileSync(path.join(removedMixed, "pnpm-workspace.yaml"), "utf8");
    expect(removedMixedWorkspace).not.toContain("^1.0.0");
    expect(removedMixedWorkspace).toContain("vibestack: 9.9.9");
    expect(JSON.parse(fs.readFileSync(path.join(removedMixed, "packages/app/package.json"), "utf8")).devDependencies.vibestack).toBe(tarball);
  });

  it("honors cache TTL, negative cache, offline fail-open, CI skip, and env overrides", () => {
    const dir = makeTempDir("vs-ver-cache-");
    const cacheFile = path.join(dir, "latest-release.json");
    const now = 1_700_000_000_000;

    expect(shouldSkipVersionCheck({ CI: "true" })).toBe(true);
    expect(shouldSkipVersionCheck({ CI: "true", VIBESTACK_CHECK_VERSION: "1" })).toBe(false);
    expect(shouldSkipVersionCheck({ VIBESTACK_SKIP_VERSION_CHECK: "1" })).toBe(true);
    expect(shouldSkipVersionCheck({ VIBESTACK_OFFLINE: "1" })).toBe(true);
    expect(shouldSkipVersionCheck({ CI: "true", VIBESTACK_LATEST_VERSION: "0.3.8" })).toBe(false);

    expect(resolveLatestVersionSync({ cacheFile, env: {}, now, allowNetwork: false })).toBeUndefined();
    expect(resolveLatestVersionSync({ cacheFile, env: { VIBESTACK_LATEST_VERSION: "v0.3.8" }, now, allowNetwork: false })).toBe("0.3.8");

    writeVersionCache(cacheFile, { latest: "0.3.8", checkedAt: now - 1000 });
    expect(readVersionCache(cacheFile)).toEqual({ latest: "0.3.8", checkedAt: now - 1000 });
    expect(resolveLatestVersionSync({ cacheFile, env: {}, now, allowNetwork: false })).toBe("0.3.8");

    writeVersionCache(cacheFile, { failedAt: now - 1000 });
    expect(resolveLatestVersionSync({ cacheFile, env: {}, now, allowNetwork: false })).toBeUndefined();

    const future = Date.now() + 10 * 365 * 24 * 60 * 60 * 1000;
    writeVersionCache(cacheFile, { latest: "0.3.8", checkedAt: future, failedAt: future });
    expect(readVersionCache(cacheFile)).toEqual({ latest: "0.3.8" });
  });
});

describe("ESLint vibestack/version rule, cache invalidation, and doctor integration", () => {
  it("errors on minor/point drift and moving /latest/ URLs, refuses disable comments, and emits non-breaking major notice by default", async () => {
    const dir = makeTempDir("vs-eslint-ver-");
    const cacheFile = path.join(dir, "cache", "latest-release.json");
    writeJson(path.join(dir, "package.json"), {
      name: "consumer-app",
      type: "module",
      devDependencies: { vibestack: "https://github.com/lalalune/vibestack/releases/download/v0.3.5/vibestack-0.3.5.tgz" },
    });
    writeJson(path.join(dir, "node_modules/vibestack/package.json"), { name: "vibestack", version: "0.3.5" });
    writeFile(path.join(dir, "eslint.config.js"), "export default [];\n");

    const lintWithLatest = async (latest: string, opts: { major?: "notice" | "warn" | "off"; allowMajor?: number; text?: string } = {}) => {
      writeVersionCache(cacheFile, { latest, checkedAt: Date.now() });
      const eslint = new ESLint({
        cwd: dir,
        overrideConfigFile: true,
        overrideConfig: vibestackConfig({
          root: dir,
          plugins: { js, tseslint },
          versionCheck: {
            cacheFile,
            env: {},
            ...(opts.major ? { major: opts.major } : {}),
            ...(opts.allowMajor !== undefined ? { allowMajor: opts.allowMajor } : {}),
          },
        }) as never,
      });
      const [result] = await eslint.lintText(opts.text ?? "export default [];\n", {
        filePath: path.join(dir, "eslint.config.js"),
      });
      return result!.messages;
    };

    const upToDate = await lintWithLatest("0.3.5");
    expect(upToDate.filter((m) => m.ruleId?.startsWith("vibestack/"))).toEqual([]);

    const patchBehind = await lintWithLatest("0.3.8");
    const versionErr = patchBehind.find((m) => m.ruleId === "vibestack/version");
    expect(versionErr?.severity).toBe(2);
    expect(versionErr?.message).toContain("0.3.5");
    expect(versionErr?.message).toContain("0.3.8");
    expect(versionErr?.message).toContain("pnpm exec vibestack upgrade");

    const disabledAttempt = await lintWithLatest("0.3.8", {
      text: "/* eslint-disable vibestack/version -- ignore */\nexport default [];\n",
    });
    expect(disabledAttempt.some((m) => m.fatal && /vibestack\/\*/.test(m.message))).toBe(true);

    const stderrChunks: string[] = [];
    const origWrite = process.stderr.write.bind(process.stderr);
    process.stderr.write = ((chunk: string | Uint8Array) => {
      stderrChunks.push(String(chunk));
      return true;
    }) as typeof process.stderr.write;
    let majorNoticeMsgs: ESLint.LintResult["messages"];
    try {
      majorNoticeMsgs = await lintWithLatest("1.0.0", { major: "notice" });
    } finally {
      process.stderr.write = origWrite;
    }
    expect(majorNoticeMsgs.filter((m) => m.ruleId?.startsWith("vibestack/"))).toEqual([]);
    expect(stderrChunks.join("")).toContain("behind major release 1.0.0");

    const majorWarnMsgs = await lintWithLatest("1.0.0", { major: "warn" });
    const majorWarn = majorWarnMsgs.find((m) => m.ruleId === "vibestack/major-version");
    expect(majorWarn?.severity).toBe(1);
    expect(majorWarn?.message).toContain("1.0.0");

    const allowedMajor = await lintWithLatest("1.0.0", { major: "warn", allowMajor: 0 });
    expect(allowedMajor.filter((m) => m.ruleId?.startsWith("vibestack/"))).toEqual([]);
  });

  it("invalidates ESLint content cache on eslint.config.js when latest version changes", async () => {
    const dir = makeTempDir("vs-eslint-cache-");
    const cacheFile = path.join(dir, "latest-release.json");
    const eslintCache = path.join(dir, ".eslintcache");
    writeJson(path.join(dir, "package.json"), {
      name: "cached-app",
      type: "module",
      devDependencies: { vibestack: "https://github.com/lalalune/vibestack/releases/download/v0.3.7/vibestack-0.3.7.tgz" },
    });
    writeJson(path.join(dir, "node_modules/vibestack/package.json"), { name: "vibestack", version: "0.3.7" });
    writeFile(path.join(dir, "eslint.config.js"), "export default [];\n");

    const runCached = async (latest: string) => {
      writeVersionCache(cacheFile, { latest, checkedAt: Date.now() });
      const eslint = new ESLint({
        cwd: dir,
        cache: true,
        cacheLocation: eslintCache,
        cacheStrategy: "content",
        overrideConfigFile: true,
        overrideConfig: vibestackConfig({
          root: dir,
          plugins: { js, tseslint },
          versionCheck: { cacheFile, env: {} },
        }) as never,
      });
      const [result] = await eslint.lintFiles([path.join(dir, "eslint.config.js")]);
      return result!.messages;
    };

    expect((await runCached("0.3.7")).filter((m) => m.ruleId === "vibestack/version")).toEqual([]);
    const afterRelease = await runCached("0.3.8");
    expect(afterRelease.some((m) => m.ruleId === "vibestack/version" && m.severity === 2)).toBe(true);
  });

  it("reports version freshness and detects apps/*/alchemy.run.ts in doctor", async () => {
    const dir = makeTempDir("vs-doctor-ver-");
    writeJson(path.join(dir, "package.json"), {
      name: "monorepo-app",
      type: "module",
      devDependencies: { vibestack: "https://github.com/lalalune/vibestack/releases/latest/download/vibestack.tgz" },
    });
    writeJson(path.join(dir, "node_modules/vibestack/package.json"), { name: "vibestack", version: "0.3.5" });
    writeFile(path.join(dir, "apps/cloud/alchemy.run.ts"), "export {};\n");

    const movingCheck = await checkVibestackVersion(dir, { env: { VIBESTACK_LATEST_VERSION: "0.3.8" } });
    expect(movingCheck?.status).toBe("warn");
    expect(movingCheck?.detail).toContain("releases/latest/download/vibestack.tgz");

    const alchemyCheck = checkAlchemy(dir, {});
    expect(alchemyCheck).toBeDefined();
    expect(alchemyCheck?.name).toBe("alchemy");
  });
});

describe("upgradeProject two-phase --finish handoff and vendored guard", () => {
  it("refuses upgrade inside a vendored repository", async () => {
    const dir = makeTempDir("vs-upgrade-vendored-");
    writeJson(path.join(dir, "package.json"), { name: "vibestack", version: "0.1.0" });
    writeFile(path.join(dir, "vibestack/spec.ts"), "export {};\n");
    await expect(upgradeProject(dir, { version: "0.3.8", dryRun: true })).rejects.toThrow(/vendors Vibestack/);
  });

  it("re-execs the newly installed vibestack binary with --finish after pnpm install swaps node_modules/vibestack", async () => {
    if (process.platform === "win32") return;
    const dir = makeTempDir("vs-upgrade-handoff-");
    const fakeBin = makeTempDir("vs-upgrade-fakebin-");
    const newPkgDir = makeTempDir("vs-upgrade-newpkg-");
    const handoffLog = path.join(dir, "handoff.json");

    writeJson(path.join(newPkgDir, "package.json"), { name: "vibestack", version: "0.3.9", type: "module" });
    writeFile(
      path.join(newPkgDir, "bin/spec.js"),
      `import fs from "node:fs";
fs.writeFileSync(${JSON.stringify(handoffLog)}, JSON.stringify({
  argv: process.argv.slice(2),
  bumped: JSON.parse(process.env.VIBESTACK_UPGRADE_BUMPED || "[]"),
}));
`,
    );

    writeJson(path.join(dir, "package.json"), {
      name: "handoff-app",
      type: "module",
      devDependencies: { vibestack: "https://github.com/lalalune/vibestack/releases/download/v0.3.5/vibestack-0.3.5.tgz" },
    });
    writeJson(path.join(dir, ".agents/.vibestack-manifest.json"), { version: "0.3.5", files: {} });

    writeFile(
      path.join(fakeBin, "pnpm"),
      `#!/bin/sh
mkdir -p "${dir}/node_modules"
rm -rf "${dir}/node_modules/vibestack"
ln -s "${newPkgDir}" "${dir}/node_modules/vibestack"
`,
    );
    fs.chmodSync(path.join(fakeBin, "pnpm"), 0o755);

    const prevPath = process.env.PATH;
    process.env.PATH = `${fakeBin}${path.delimiter}${path.dirname(process.execPath)}${path.delimiter}${prevPath ?? ""}`;
    try {
      const result = await upgradeProject(dir, { version: "0.3.9", warn: () => {} });
      expect(result.handedOff).toBe(true);
      expect(result.toVersion).toBe("0.3.9");
      const recorded = JSON.parse(fs.readFileSync(handoffLog, "utf8")) as { argv: string[]; bumped: string[] };
      expect(recorded.argv).toEqual(["upgrade", "--finish", "--from-version", "0.3.5"]);
      expect(recorded.bumped.some((entry) => entry.includes("vibestack-0.3.9.tgz"))).toBe(true);
    } finally {
      process.env.PATH = prevPath;
    }
  });
});

describe("upstreamed Grace fixes (emulate CORS/discovery, Dafny Event disambiguation, TS NoInfer)", () => {
  it("reflects Origin with Access-Control-Allow-Credentials on preflight and faults, and strips VITE_/NEXT_PUBLIC_ prefixes", async () => {
    const server = await createEmulatorServer({
      createInitial: () => ({}),
      onRequest: (_req, res) => {
        res.writeHead(200, { "content-type": "application/json" });
        res.end("{}");
      },
    });
    try {
      const preflight = await fetch(`${server.origin}/items`, {
        method: "OPTIONS",
        headers: { origin: "http://localhost:5173", "access-control-request-headers": "If-Match, Content-Type" },
      });
      expect(preflight.status).toBe(204);
      expect(preflight.headers.get("access-control-allow-origin")).toBe("http://localhost:5173");
      expect(preflight.headers.get("access-control-allow-credentials")).toBe("true");
      expect(preflight.headers.get("vary")).toBe("Origin");
      expect(preflight.headers.get("access-control-allow-headers")).toContain("If-Match");

      await fetch(`${server.origin}/__control/fault`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ path: "/items", status: 503 }),
      });
      const faulted = await fetch(`${server.origin}/items`, {
        headers: { origin: "http://localhost:5173" },
      });
      expect(faulted.status).toBe(503);
      expect(faulted.headers.get("access-control-allow-origin")).toBe("http://localhost:5173");
      expect(faulted.headers.get("access-control-allow-credentials")).toBe("true");
    } finally {
      await server.stop();
    }

    const scanDir = makeTempDir("vs-discover-");
    writeJson(path.join(scanDir, "package.json"), { name: "discover-app", type: "module" });
    writeFile(
      path.join(scanDir, "src/client.ts"),
      `const key = process.env.VITE_OPENAI_API_KEY;\nconst url = "https://connectivitycheck.gstatic.com/generate_204";\nexport { key, url };\n`,
    );
    const audit = auditExternalServices(scanDir);
    expect(audit.services.some((s) => s.service === "openai")).toBe(true);
    expect(audit.services.some((s) => s.service === "connectivity-check")).toBe(true);
  });

  it("disambiguates colliding Event destructor types in Dafny and emits NoInfer on TS mapPut/mapHas", async () => {
    const specText = `# Collision

## Story: Mixed payloads

> As a user, I send events with same-named params of different types.

### State and transitions

\`\`\`quint
type Status = Idle | Busy({ label: str })
type StatusAlias = Status
type State = { items: str -> int, status: StatusAlias }

pure val initial: State = { items: Map(), status: Idle }

pure def statusLabel(s: StatusAlias): str = match s {
  | Idle => "idle"
  | Busy(b) => b.label
}

pure def setCount(s: State, value: int): State =
  { ...s, items: s.items.put("k", value) }

pure def setLabel(s: State, value: str): State =
  { ...s, status: Busy({ label: value }) }

pure def hasKey(s: State, k: str): bool = s.items.keys().contains(k)
\`\`\`
`;
    const { model } = await compileSpecMarkdown(makeTempDir, "collision", specText, "vs-gen-fixes");

    const dfyBundle = emitDafnyBundle([], model);
    expect(dfyBundle.dfy).toContain("setCount(value_setCount: int)");
    expect(dfyBundle.dfy).toContain("setLabel(value_setLabel: string)");
    expect(dfyBundle.dfy).toContain("s.Idle?");

    expect(model.ts).toContain("k: NoInfer<K>, v: NoInfer<V>");
    expect(model.ts).toContain("k: NoInfer<K>");
  });
});
