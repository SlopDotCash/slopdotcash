import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { choosesSignOff, detectOwnerLang, loadConfig, workspaceMemberDirs, type TargetLang, type VibestackConfig, type VibestackMode } from "./config.ts";
import { doctor, formatDoctorReport, type DoctorReport } from "./doctor.ts";
import { readReviewLock } from "./review.ts";
import { exec, writeWhole } from "./run.ts";
import { GENERATED_AGENT_IGNORES, linkAgentHooks, linkProjectAgents, projectClaudeSettings, REGISTRY, resolvePackageAssets, setupProjectAgents, SKILL_ROOT, TOOL_IGNORE_DIRS, vibestackCommand, WORKTREE_DIR, type PackageAssets } from "./skill-links.ts";
import { VITEST_CONFIG } from "./testing/check.ts";
import { compareSemver, defaultVersionCachePath, detectProjectVibestack, parseSemver, readVersionCache, writeVersionCache } from "./version-check.ts";

export const MANIFEST_PATH = ".agents/.vibestack-manifest.json";
export const GITHUB_RELEASES_BASE = "https://github.com/lalalune/vibestack/releases";
const MIN_NODE = 26;

export type ReleasePackage = "vibestack" | "vibestack-studio" | "create-vibestack";

const RELEASE_VERSION = /^v?\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/;
const LATEST_RELEASE_TIMEOUT_MS = 30_000;

export function versionedReleaseTarballUrl(pkg: ReleasePackage, version: string): string {
  const bare = version.startsWith("v") ? version.slice(1) : version;
  return `${GITHUB_RELEASES_BASE}/download/v${bare}/${pkg}-${bare}.tgz`;
}

/**
 * The version of Vibestack's latest release, from the tag page `releases/latest` redirects to. A project is pinned to that
 * release's own tarball, never to the latest URL, whose first download pnpm's lockfile keeps for every later upgrade.
 */
async function latestReleaseVersion(): Promise<string> {
  const latest = `${GITHUB_RELEASES_BASE}/latest`;
  const nameIt = `name the release: ${vibestackCommand("upgrade <version>")}`;
  const response = await fetch(latest, { method: "HEAD", redirect: "follow", signal: AbortSignal.timeout(LATEST_RELEASE_TIMEOUT_MS) }).catch((error: unknown) => {
    const why = error instanceof Error ? [error.message, error.cause instanceof Error ? error.cause.message : undefined].filter(Boolean).join(": ") : String(error);
    throw new Error(`${latest} could not be reached (${why}); ${nameIt}`, { cause: error });
  });
  const tag = /\/releases\/tag\/([^/?#]+)$/.exec(response.url)?.[1];
  if (!tag || !RELEASE_VERSION.test(tag)) {
    throw new Error(`${latest} led to ${response.url || `status ${response.status}`}, not a release's tag; ${nameIt}`);
  }
  return tag;
}

export async function resolveReleaseSpec(version?: string): Promise<string> {
  const named = !version || version === "latest" ? await latestReleaseVersion() : version;
  return RELEASE_VERSION.test(named) ? versionedReleaseTarballUrl("vibestack", named) : named;
}

const VIBELANG_DEPS = ["effect", "@effect/platform-node", "vibelang-runtime"] as const;
const VIBELANG_DEV_DEPS = ["vibelang", "vibelang-vite", "vite", "vitest", "@effect/vitest", "@types/node", "@antithesishq/bombadil"] as const;
const ALIGNED_PINS = ["effect", "@effect/platform-node", "@effect/vitest", "@antithesishq/bombadil", "@vitest/browser-playwright", "playwright", "typescript", "vibelang", "vibelang-runtime", "vibelang-vite", "vite", "vitest"] as const;

export const GITIGNORE_ENTRIES = [
  "node_modules/",
  ...TOOL_IGNORE_DIRS.map((dir) => `${dir}/`),
  "test/__traces__/",
  ".env",
  ".env.*",
  "!.env.example",
  ...GENERATED_AGENT_IGNORES,
  `/${REGISTRY}*`,
];

export interface ManagedManifest {
  version: string;
  files: Record<string, string>;
}

export interface InitOptions {
  lang?: TargetLang;
  mode?: VibestackMode;
  exclude?: string[];
  yes?: boolean;
  warn?: (message: string) => void;
}

export interface UpgradeOptions {
  version?: string;
  dryRun?: boolean;
  from?: string;
  force?: boolean;
  finish?: boolean;
  fromVersion?: string;
  warn?: (message: string) => void;
}

export interface UpgradeResult {
  fromVersion?: string;
  toVersion: string;
  dryRun: boolean;
  handedOff?: boolean;
  bumped: string[];
  added: string[];
  updated: string[];
  removed: string[];
  conflicts: string[];
  pinned: string[];
  linked: string[];
  doctor?: DoctorReport;
}

const sha256 = (bytes: Buffer | string) => createHash("sha256").update(bytes).digest("hex");

function readManifest(root: string): ManagedManifest | undefined {
  const file = path.join(root, MANIFEST_PATH);
  if (!fs.existsSync(file)) return undefined;
  try {
    const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as Partial<ManagedManifest>;
    if (parsed && typeof parsed === "object" && parsed.files && typeof parsed.files === "object") {
      return { version: typeof parsed.version === "string" ? parsed.version : "0.0.0", files: { ...parsed.files } };
    }
  } catch { /* treat unreadable manifest as absent */ }
  return undefined;
}

function writeManifest(root: string, manifest: ManagedManifest) {
  const sorted = Object.fromEntries(Object.entries(manifest.files).sort(([a], [b]) => a.localeCompare(b)));
  writeWhole(path.join(root, MANIFEST_PATH), JSON.stringify({ version: manifest.version, files: sorted }, null, 2) + "\n");
}

function readRootPackageDeps(root: string): Record<string, string> {
  const pkgFile = path.join(root, "package.json");
  if (!fs.existsSync(pkgFile)) return {};
  try {
    const pkg = JSON.parse(fs.readFileSync(pkgFile, "utf8")) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    return { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) };
  } catch {
    return {};
  }
}

function projectUsesAlchemy(root: string): boolean {
  const dirs = [root, ...workspaceMemberDirs(root).map((rel) => path.join(root, rel))];
  if (dirs.some((dir) => fs.existsSync(path.join(dir, "alchemy.run.ts")))) return true;
  const deps = readRootPackageDeps(root);
  if ("alchemy" in deps || "@alchemy.run/cloudflare" in deps) return true;
  const wsFile = path.join(root, "pnpm-workspace.yaml");
  if (fs.existsSync(wsFile)) {
    try {
      if (/\balchemy\b/.test(fs.readFileSync(wsFile, "utf8"))) return true;
    } catch { /* ignore unreadable workspace file */ }
  }
  return false;
}

function projectUsesVibelang(root: string): boolean {
  const deps = readRootPackageDeps(root);
  if ("vibelang" in deps || "vibelang-runtime" in deps) return true;
  const wsFile = path.join(root, "pnpm-workspace.yaml");
  if (fs.existsSync(wsFile)) {
    try {
      if (/\bvibelang\b/.test(fs.readFileSync(wsFile, "utf8"))) return true;
    } catch { /* ignore */ }
  }
  return false;
}

function projectUsesWrangler(root: string): boolean {
  if (["wrangler.toml", "wrangler.json", "wrangler.jsonc"].some((f) => fs.existsSync(path.join(root, f)))) return true;
  return "wrangler" in readRootPackageDeps(root);
}

function projectHasJsTests(root: string): boolean {
  if (["test", "vitest.config.ts", "vitest.config.mts", "vitest.config.js"].some((f) => fs.existsSync(path.join(root, f)))) return true;
  const deps = readRootPackageDeps(root);
  return "vitest" in deps || "@antithesishq/bombadil" in deps;
}

type SkillFilter = (relUnderSkills: string) => boolean;

function makeSkillFilter(root: string, isNonJs: boolean, mode: VibestackMode): SkillFilter {
  if (!isNonJs && mode === "vibelang") return () => true;
  const hasAlchemy = !isNonJs && projectUsesAlchemy(root);
  return (rel: string) => {
    const top = rel.split("/")[0];
    if (top === "benchmark-checklist" || top === "LICENSE.pstack") return false;
    if (top === "alchemy") return hasAlchemy;
    return true;
  };
}

function existingSkillFiles(root: string): Set<string> {
  const found = new Set<string>();
  const base = path.join(root, SKILL_ROOT);
  const walk = (rel = "") => {
    const dir = rel ? path.join(base, rel) : base;
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const nextRel = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(nextRel);
      else if (entry.isFile()) found.add(`${SKILL_ROOT}/${nextRel}`);
    }
  };
  walk();
  return found;
}

const NON_JS_TOOLCHAIN_DESC: Readonly<Record<Exclude<TargetLang, "vibelang" | "ts">, string>> = {
  rust: "Cargo (`cargo test`), strict Clippy (`cargo clippy --all-targets -- -D warnings`), and `cargo fmt --check`",
  python: "`uv`, Pyright (`pyright`/`basedpyright`/`ty`/`mypy`), Ruff lint/format, and `pytest`",
  solidity: "Foundry (`forge build`, `forge test`) and conformance verification",
  solana: "Cargo, Solana SBF (`cargo build-sbf`), and Anchor/native program tests",
  swift: "SwiftPM (`swift build`, `swift test`)",
  kotlin: "Gradle (`./gradlew test`)",
  "specs-only": "Quint model checking and Dafny proofs",
};

function buildNonJsAgentsMd(lang: Exclude<TargetLang, "vibelang" | "ts">): string {
  return [
    "# Operating procedure for agents",
    "",
    "Each application starts at `spec/index.md`: its stories, the rules each story",
    "needs, and their Quint model. `gen/` is derived from it. `vibestack check`",
    "detects; you translate: story -> rule, rule -> Quint, changed Quint -> prose,",
    "counterexample -> rule. After any change to `spec/` or `src/`, run",
    "`vibestack check` and fix the first `✗` it names until it says `next: all green`,",
    "or until all that is left is the user's review items or unproved obligations.",
    "",
    "## Working on a task",
    "",
    "- Open with the user's goal and the smallest change that meets it, and go on",
    "  without waiting. If the evidence rules the change out, show it and stop.",
    "- Proceed on reversible work. Give your real judgment; \"no\" is an answer.",
    "",
    "## Hard rules",
    "",
    "- Never weaken, delete or rename a rule (`always`, `step`, `sometimes`,",
    "  `leadsTo`, `law`) or a test just to make a check pass. When the user's",
    "  request contradicts a rule, change the rule's prose and its Quint together",
    "  and tell the user which rule changed and why.",
    "- Logic belongs in the spec as a `pure def`. Hand-write source code only for",
    "  what touches the outside world or what Quint cannot express.",
    "- Run `vibestack accept` only when the user asks.",
    "- Never edit `gen/`, `.spec-cache/`, `.studio/` or `spec/lock.json`, and add no",
    "  extra Markdown documents: put what you learn in the spec or a test.",
    "- Fix the root cause, not the symptom.",
    "",
    "## The stack",
    "",
    `This repository targets \`${lang}\` using ${NON_JS_TOOLCHAIN_DESC[lang]}.`,
    "See `SPEC.md` for specification and configuration details.",
    "",
    "## Tests",
    "",
    "- Cite the story heading each test verifies (e.g. `spec/index.md, \"Story: ...\"`).",
    "- Prefer real local execution; fake only external services that cost money or",
    "  cannot be reset locally, at the boundary.",
    "",
    "## Definition of done",
    "",
    "`vibestack check` is green, and your summary names every rule you changed or",
    "removed. Skills in `.agents/skills/` (`prove`, `remote`, `worktrees`) load when",
    "their work comes up.",
    "",
  ].join("\n");
}

function agentsProcedureFor(assets: PackageAssets, nonJsLang: TargetLang | undefined): string | undefined {
  if (nonJsLang !== undefined && NON_JS_TARGETS.has(nonJsLang)) {
    return buildNonJsAgentsMd(nonJsLang as Exclude<TargetLang, "vibelang" | "ts">);
  }
  return fs.existsSync(assets.agentsMd) ? fs.readFileSync(assets.agentsMd, "utf8") : undefined;
}

function collectManagedAssets(assets: PackageAssets, skillFilter?: SkillFilter): Map<string, Buffer> {
  const managed = new Map<string, Buffer>();
  const walkSkills = (baseDir: string, rel = "") => {
    const dir = rel ? path.join(baseDir, rel) : baseDir;
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (entry.name === ".DS_Store") continue;
      const nextRel = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walkSkills(baseDir, nextRel);
      else if (entry.isFile()) {
        if (skillFilter && !skillFilter(nextRel)) continue;
        managed.set(`${SKILL_ROOT}/${nextRel}`, fs.readFileSync(path.join(dir, entry.name)));
      }
    }
  };
  for (const dir of assets.skillsDirs) walkSkills(dir);

  if (fs.existsSync(assets.claudeSettings)) {
    managed.set(".agents/claude-settings.json", Buffer.from(projectClaudeSettings(assets), "utf8"));
  }

  if (fs.existsSync(assets.specMd)) {
    managed.set("SPEC.md", fs.readFileSync(assets.specMd));
  }
  return managed;
}

function updateMarkedBlock(
  filePath: string,
  startMarker: string,
  endMarker: string,
  body: string,
  dryRun = false,
): boolean {
  const previous = fs.existsSync(filePath) ? fs.readFileSync(filePath, "utf8") : "";
  const eol = previous.includes("\r\n") ? "\r\n" : "\n";
  const normalizedBody = body.trim().replace(/\r?\n/g, eol);
  const block = `${startMarker}${eol}${normalizedBody}${eol}${endMarker}`;
  const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const starts = [...previous.matchAll(new RegExp(escapeRegex(startMarker), "g"))];
  const ends = [...previous.matchAll(new RegExp(escapeRegex(endMarker), "g"))];
  if (starts.length !== ends.length || starts.length > 1 || (starts.length === 1 && starts[0].index! > ends[0].index!)) {
    throw new Error(`${path.basename(filePath)}: repair the duplicated or incomplete Vibestack markers first`);
  }
  const updated = starts.length
    ? previous.slice(0, starts[0].index) + block + previous.slice(ends[0].index! + ends[0][0].length)
    : previous.trim() === normalizedBody
      ? `${block}${eol}`
      : `${previous.trimEnd()}${previous.trim() ? eol + eol : ""}${block}${eol}`;
  if (updated === previous) return false;
  if (!dryRun) writeWhole(filePath, updated);
  return true;
}

const JS_GITIGNORE_ENTRIES = ["node_modules/", "dist/", ".vibe/", ".turbo/", ".alchemy/", ".wrangler/", "test/__traces__/"] as const;
const TARGET_GITIGNORE_ENTRIES: Readonly<Record<Exclude<TargetLang, "vibelang" | "ts">, readonly string[]>> = {
  rust: ["target/"],
  python: [".venv/", "__pycache__/", ".pytest_cache/", ".ruff_cache/", ".mypy_cache/", ".hypothesis/", "dist/", "build/"],
  solidity: ["out/", "cache/", "broadcast/"],
  solana: ["target/", ".anchor/", "test-ledger/"],
  swift: [".build/", ".swiftpm/", "DerivedData/"],
  kotlin: [".gradle/", "build/"],
  "specs-only": [],
};
const UNIVERSAL_GITIGNORE_ENTRIES = [
  "gen/",
  ".spec-cache/",
  ".studio/",
  ".cache/",
  `${WORKTREE_DIR}/`,
  ".env",
  ".env.*",
  "!.env.example",
  ...GENERATED_AGENT_IGNORES,
  `/${REGISTRY}*`,
] as const;

export function gitignoreEntriesFor(root: string, explicitLang?: TargetLang, explicitMode?: VibestackMode): string[] {
  const langs = new Set<TargetLang>();
  if (explicitLang) langs.add(explicitLang);
  if (fs.existsSync(path.join(root, "vibestack.json"))) {
    try {
      const cfg = loadConfig(root);
      langs.add(cfg.defaults.lang);
      for (const owner of Object.values(cfg.spec.ownerConfigs)) {
        for (const t of owner.targets) langs.add(t);
      }
    } catch { /* ignore unreadable config */ }
  }
  const hasAnchor = fs.existsSync(path.join(root, "Anchor.toml"));
  if (hasAnchor) langs.add("solana");
  if (fs.existsSync(path.join(root, "Cargo.toml")) && !hasAnchor) langs.add("rust");
  if (fs.existsSync(path.join(root, "pyproject.toml"))) langs.add("python");
  if (fs.existsSync(path.join(root, "foundry.toml"))) langs.add("solidity");
  if (fs.existsSync(path.join(root, "Package.swift"))) langs.add("swift");
  if (fs.existsSync(path.join(root, "build.gradle.kts")) || fs.existsSync(path.join(root, "build.gradle"))) langs.add("kotlin");

  const isExplicitNonJs = explicitLang !== undefined && NON_JS_TARGETS.has(explicitLang);
  const isNonJsOnly = isExplicitNonJs || (langs.size > 0 && [...langs].every((lang) => NON_JS_TARGETS.has(lang)));
  const isSpecsOnly = explicitLang === "specs-only" || (langs.has("specs-only") && !langs.has("vibelang") && !langs.has("ts"));
  const isVibelangMode = explicitMode === undefined
    ? explicitLang === "vibelang" || (explicitLang === undefined && (langs.has("vibelang") || (langs.size === 0 && detectMode(root) === "vibelang")))
    : explicitMode === "vibelang";
  const includeJs = langs.has("vibelang")
    || langs.has("ts")
    || (hasNodeManifest(root) && !isNonJsOnly)
    || langs.size === 0;

  const entries: string[] = [];
  const seen = new Set<string>();
  const add = (list: readonly string[]) => {
    for (const item of list) {
      if (!seen.has(item)) {
        seen.add(item);
        entries.push(item);
      }
    }
  };
  if (includeJs) {
    if (isVibelangMode) {
      add(JS_GITIGNORE_ENTRIES);
    } else {
      add(["node_modules/", "dist/"]);
      if (projectUsesVibelang(root)) add([".vibe/"]);
      if (fs.existsSync(path.join(root, "turbo.json"))) add([".turbo/"]);
      if (projectUsesAlchemy(root) || projectUsesWrangler(root)) add([".alchemy/", ".wrangler/"]);
      if (projectHasJsTests(root)) add(["test/__traces__/"]);
    }
  } else if (isSpecsOnly && fs.existsSync(path.join(root, "package.json"))) {
    add(["node_modules/"]);
  }
  for (const lang of ["rust", "python", "solidity", "solana", "swift", "kotlin", "specs-only"] as const) {
    if (langs.has(lang)) add(TARGET_GITIGNORE_ENTRIES[lang]);
  }
  add(UNIVERSAL_GITIGNORE_ENTRIES);
  return entries;
}

function updateGitignore(root: string, dryRun = false, explicitLang?: TargetLang, explicitMode?: VibestackMode): boolean {
  const file = path.join(root, ".gitignore");
  const entries = gitignoreEntriesFor(root, explicitLang, explicitMode);
  const previous = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
  const existingLines = new Set(previous.split(/\r?\n/));
  if (!previous.includes("# vibestack:start") && entries.every((entry) => existingLines.has(entry))) {
    return false;
  }
  return updateMarkedBlock(file, "# vibestack:start", "# vibestack:end", entries.join("\n"), dryRun);
}

function toolchainPins(assets: PackageAssets): Record<string, string> {
  const pkg = assets.packageJson as Record<string, Record<string, string> | undefined>;
  return {
    ...(pkg.dependencies ?? {}),
    ...(pkg.peerDependencies ?? {}),
    ...(pkg.devDependencies ?? {}),
  };
}

const NON_JS_TARGETS = new Set<TargetLang>(["rust", "python", "solidity", "solana", "swift", "kotlin", "specs-only"]);

function detectNonJsTarget(root: string): TargetLang | undefined {
  const configPath = path.join(root, "vibestack.json");
  if (fs.existsSync(configPath)) {
    const config = loadConfig(root);
    if (NON_JS_TARGETS.has(config.defaults.lang)) return config.defaults.lang;
    const ownerConfigs = Object.values(config.spec.ownerConfigs);
    if (ownerConfigs.length > 0 && ownerConfigs.every((owner) =>
      NON_JS_TARGETS.has(owner.lang) && !owner.targets.includes("vibelang") && !owner.targets.includes("ts"))) {
      return ownerConfigs[0].lang;
    }
    return undefined;
  }
  if (fs.existsSync(path.join(root, "Anchor.toml"))) return "solana";
  if (fs.existsSync(path.join(root, "foundry.toml"))) return "solidity";
  if (!fs.existsSync(path.join(root, "package.json"))) {
    return detectOwnerLang(root);
  }
  return undefined;
}

function hasNodeManifest(root: string): boolean {
  return fs.existsSync(path.join(root, "package.json")) || fs.existsSync(path.join(root, "pnpm-workspace.yaml"));
}

function detectMode(root: string): VibestackMode {
  if (fs.existsSync(path.join(root, "vibestack.json"))) return loadConfig(root).mode;
  const pkgFile = path.join(root, "package.json");
  const pkg = fs.existsSync(pkgFile) ? JSON.parse(fs.readFileSync(pkgFile, "utf8")) as Record<string, any> : {};
  if (pkg.vibestack?.mode) return loadConfig(root).mode;
  const allDeps = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) };
  if ("vibelang" in allDeps || "vibelang-runtime" in allDeps) return "vibelang";
  const wsFile = path.join(root, "pnpm-workspace.yaml");
  if (fs.existsSync(wsFile) && /\bvibelang\b/.test(fs.readFileSync(wsFile, "utf8"))) return "vibelang";
  const hasExistingCode = fs.existsSync(path.join(root, "tsconfig.json")) || fs.existsSync(path.join(root, "src"));
  return hasExistingCode ? "typescript" : "vibelang";
}

function updatePostinstall(scripts: Record<string, string>): { changed: boolean; value: string } {
  if (scripts["pnpm:devPreinstall"]?.includes("skill-links")) {
    return { changed: false, value: scripts.postinstall ?? "" };
  }
  const current = scripts.postinstall ?? "";
  if (current === "vibestack link" || /(?:^| && )vibestack link(?:$| && )/.test(current)) {
    return { changed: false, value: current };
  }
  if (/^spec init(?:$| && )/.test(current)) {
    return { changed: true, value: current.replace(/^spec init/, "vibestack link") };
  }
  return { changed: true, value: current ? `${current} && vibestack link` : "vibestack link" };
}

function addMissingScripts(json: Record<string, any>, mode: VibestackMode, isWorkspace: boolean): string[] {
  const scripts: Record<string, string> = { ...(json.scripts ?? {}) };
  const added: string[] = [];
  const coreScripts: [string, string][] = [
    ["check", "spec check"],
    ["gen", "spec gen"],
    ["accept", "spec accept"],
    ["new", "spec new"],
    ["studio", "spec studio"],
  ];
  for (const [name, cmd] of coreScripts) {
    const existing = scripts[name];
    if (!existing) {
      scripts[name] = cmd;
      added.push(name);
    } else if (!existing.includes("spec") && !scripts[`spec:${name}`]) {
      scripts[`spec:${name}`] = cmd;
      added.push(`spec:${name}`);
    }
  }
  if (mode === "vibelang") {
    const modeScripts = isWorkspace
      ? ([["dev", "spec studio"], ["test", "vitest run"]] as const)
      : ([["dev", "spec studio"], ["build", "vibelang"], ["test", "vitest run"]] as const);
    for (const [name, cmd] of modeScripts) {
      if (!scripts[name] || (name === "test" && /no test specified/.test(scripts[name]))) {
        scripts[name] = cmd;
        added.push(name);
      }
    }
  }
  const post = updatePostinstall(scripts);
  if (post.changed) {
    scripts.postinstall = post.value;
    added.push("postinstall");
  }
  if (added.length) json.scripts = scripts;
  return added;
}

export function initProject(root: string, options: InitOptions = {}): string[] {
  const warn = options.warn ?? ((message: string) => console.warn(`note: ${message}`));
  const assets = resolvePackageAssets();
  const explicitLang = options.lang;
  const nonJsLang = explicitLang !== undefined
    ? (NON_JS_TARGETS.has(explicitLang) ? explicitLang : undefined)
    : (detectNonJsTarget(root) ?? (options.mode === "specs-only" ? "specs-only" : undefined));
  const isNonJs = nonJsLang !== undefined;
  const mode: VibestackMode = options.mode
    ?? (explicitLang === "specs-only" ? "specs-only"
      : explicitLang === "ts" ? "typescript"
      : explicitLang === "vibelang" ? "vibelang"
      : detectMode(root));
  const done: string[] = [];
  const isWorkspace = fs.existsSync(path.join(root, "pnpm-workspace.yaml"));

  const configPath = path.join(root, "vibestack.json");
  const hasConfigFile = fs.existsSync(configPath);
  const shouldWriteConfig = isNonJs || explicitLang !== undefined || mode !== "vibelang" || (options.exclude && options.exclude.length > 0);
  if (shouldWriteConfig) {
    const existingRaw = hasConfigFile ? fs.readFileSync(configPath, "utf8") : undefined;
    const existing: VibestackConfig = existingRaw ? JSON.parse(existingRaw) : {};
    const excludeBlock = options.exclude?.length
      ? { spec: { ...(existing.spec ?? {}), exclude: [...new Set([...(existing.spec?.exclude ?? []), ...options.exclude])] } }
      : {};
    let nextConfig: VibestackConfig;
    if (isNonJs) {
      const writeMode = options.mode
        ? { mode: options.mode }
        : (nonJsLang === "specs-only" && (!hasConfigFile || explicitLang === "specs-only"))
          ? { mode: "specs-only" as const }
          : {};
      const writeDefaults = nonJsLang !== "specs-only" && (!hasConfigFile || explicitLang !== undefined)
        ? { defaults: { ...(existing.defaults ?? {}), lang: nonJsLang } }
        : {};
      nextConfig = { ...existing, ...writeMode, ...writeDefaults, ...excludeBlock };
    } else if (explicitLang === "ts" || explicitLang === "vibelang") {
      nextConfig = {
        ...existing,
        mode,
        defaults: { ...(existing.defaults ?? {}), lang: explicitLang },
        ...excludeBlock,
      };
    } else {
      nextConfig = { ...existing, mode, ...excludeBlock };
    }
    const nextRaw = `${JSON.stringify(nextConfig, null, 2)}\n`;
    if (!hasConfigFile || existingRaw !== nextRaw) {
      writeWhole(configPath, nextRaw);
      done.push("vibestack.json");
    }
  }

  const procedure = agentsProcedureFor(assets, nonJsLang);
  if (procedure !== undefined) {
    if (updateMarkedBlock(path.join(root, "AGENTS.md"), "<!-- vibestack:start -->", "<!-- vibestack:end -->", procedure)) {
      done.push("AGENTS.md (Vibestack instructions)");
    }
  }
  if (updateGitignore(root, false, explicitLang, options.mode)) done.push(".gitignore");

  const skillFilter = makeSkillFilter(root, isNonJs, mode);
  const preExistingSkills = existingSkillFiles(root);
  const rawAgentAdded = setupProjectAgents(root, warn);
  const agentAdded: string[] = [];
  const skillPrefix = `${SKILL_ROOT}/`;
  for (const item of rawAgentAdded) {
    if (item.startsWith(skillPrefix)) {
      const rel = item.slice(skillPrefix.length);
      if (!skillFilter(rel) && !preExistingSkills.has(item)) {
        const target = path.join(root, item);
        fs.rmSync(target, { force: true });
        pruneEmptyDirs(root, path.dirname(target));
        continue;
      }
    }
    agentAdded.push(item);
  }
  if (agentAdded.length) done.push(...agentAdded);

  const managed = collectManagedAssets(assets, skillFilter);
  const specTarget = path.join(root, "SPEC.md");
  if (!fs.lstatSync(specTarget, { throwIfNoEntry: false }) && managed.has("SPEC.md")) {
    writeWhole(specTarget, managed.get("SPEC.md")!);
    done.push("SPEC.md");
  }

  if (fs.lstatSync(path.join(root, ".agents"), { throwIfNoEntry: false })?.isDirectory()) {
    const prevManifest = readManifest(root);
    const manifestFiles: Record<string, string> = { ...(prevManifest?.files ?? {}) };
    for (const [rel] of managed) {
      if (manifestFiles[rel]) continue;
      const target = path.join(root, rel);
      if (fs.existsSync(target) && fs.lstatSync(target).isFile()) manifestFiles[rel] = sha256(fs.readFileSync(target));
    }
    const nextManifest: ManagedManifest = { version: assets.version, files: manifestFiles };
    const nextSorted = JSON.stringify({ version: nextManifest.version, files: Object.fromEntries(Object.entries(nextManifest.files).sort(([a], [b]) => a.localeCompare(b))) }, null, 2) + "\n";
    const manifestFile = path.join(root, MANIFEST_PATH);
    const prevRaw = fs.existsSync(manifestFile) ? fs.readFileSync(manifestFile, "utf8") : undefined;
    if (prevRaw !== nextSorted) {
      writeManifest(root, nextManifest);
      if (!prevManifest) done.push(MANIFEST_PATH);
    }
  }

  const addIfMissing = (file: string, content: () => string) => {
    const target = path.join(root, file);
    if (fs.lstatSync(target, { throwIfNoEntry: false })) return;
    writeWhole(target, content());
    done.push(file);
  };

  if (!isNonJs && mode === "vibelang") {
    addIfMissing("tsconfig.json", () => JSON.stringify({
      compilerOptions: { target: "es2023", module: "nodenext", strict: true, skipLibCheck: true, types: ["node"], rootDir: ".", rootDirs: [".", ".vibe/declarations"], outDir: "dist", noEmitOnError: true, rewriteRelativeImportExtensions: true },
      include: ["src", "test", "gen/*.ts", "gen/*.vibe"],
      vibe: { sidecarDir: ".vibe/declarations" },
    }, null, 2) + "\n");
    addIfMissing("vitest.config.ts", () => VITEST_CONFIG);
  }
  const specDir = loadConfig(root).spec.dir;
  if (!fs.existsSync(path.join(root, specDir))) addIfMissing(`${specDir}/index.md`, () => "");

  if (isNonJs) return done;

  const pkgFile = path.join(root, "package.json");
  const json: Record<string, any> = fs.existsSync(pkgFile) ? JSON.parse(fs.readFileSync(pkgFile, "utf8")) : {};
  const addedScripts = addMissingScripts(json, mode, isWorkspace);
  let manifestChanged = addedScripts.length > 0;
  if (addedScripts.length) done.push(`package.json scripts: ${addedScripts.join(", ")}`);

  if (mode === "vibelang" && !isWorkspace) {
    const pins = toolchainPins(assets);
    const has = { ...(json.dependencies ?? {}), ...(json.devDependencies ?? {}) };
    const missingDeps = Object.fromEntries(VIBELANG_DEPS.filter((n) => !(n in has) && pins[n]).map((n) => [n, pins[n]]));
    const missingDev = Object.fromEntries(VIBELANG_DEV_DEPS.filter((n) => !(n in has) && pins[n]).map((n) => [n, pins[n]]));
    const needed = [...Object.keys(missingDeps), ...Object.keys(missingDev)];
    if (needed.length) {
      json.dependencies = { ...(json.dependencies ?? {}), ...missingDeps };
      json.devDependencies = { ...(json.devDependencies ?? {}), ...missingDev };
      if (pins["@effect/platform-node"]) {
        json.pnpm = { ...(json.pnpm ?? {}), overrides: { "@effect/platform-node-shared": pins["@effect/platform-node"], ...(json.pnpm?.overrides ?? {}) } };
      }
      manifestChanged = true;
      done.push(`package.json VibeLang toolchain: ${needed.join(", ")} (run pnpm install)`);
    }
  }

  if (json.packageManager === undefined) { json.packageManager = "pnpm@10.24.0"; manifestChanged = true; done.push("package.json packageManager: pnpm@10.24.0"); }
  if (json.engines?.node === undefined) { json.engines = { ...(json.engines ?? {}), node: `>=${MIN_NODE}` }; manifestChanged = true; done.push(`package.json engines.node: >=${MIN_NODE}`); }
  if (json.type === undefined) { json.type = "module"; manifestChanged = true; done.push('package.json "type": "module"'); }
  else if (json.type !== "module") warn(`package.json: "type" is ${JSON.stringify(json.type)}; ES imports in src/ and test/ expect "type": "module"`);

  if (manifestChanged) writeWhole(pkgFile, JSON.stringify(json, null, 2) + "\n");
  return done;
}

function resolveLocalPackage(root: string, fromPath: string): { spec: string; dir?: string } {
  const resolved = path.resolve(root, fromPath);
  if (!fs.existsSync(resolved)) throw new Error(`--from path does not exist: ${resolved}`);
  if (fs.statSync(resolved).isFile()) return { spec: `file:${path.relative(root, resolved) || resolved}` };
  const nestedPkg = path.join(resolved, "packages", "vibestack");
  const pkgDir = fs.existsSync(path.join(nestedPkg, "package.json")) ? nestedPkg : resolved;
  if (!fs.existsSync(path.join(pkgDir, "package.json"))) {
    throw new Error(`--from directory does not contain a vibestack package.json: ${resolved}`);
  }
  const rel = path.relative(root, pkgDir).split(path.sep).join("/");
  return { spec: `file:${rel.startsWith(".") ? rel : `./${rel}`}`, dir: pkgDir };
}

function isCatalogAllowedVersion(spec: string): boolean {
  return !/^(?:file:|link:|workspace:|https?:|git\+|git:|github:)/i.test(spec);
}

function formatYamlScalar(value: string): string {
  return /[:\s#"'{}[\],&*?|>!%@`]/.test(value) ? JSON.stringify(value) : value;
}

/** The key a top-level line of pnpm-workspace.yaml opens a block of indented lines with, a comment after it allowed; none for a key written with its value. */
const yamlBlockKey = (line: string) => /^([A-Za-z0-9_-]+):\s*(?:#.*)?$/.exec(line)?.[1];

/**
 * `content` with the `pkg` pin of one section replaced, or removed when `nextValue` is undefined. The catalog section is
 * the default catalog — the `catalog:` block or `catalogs.default` — or, with `catalogName`, that entry of `catalogs:`.
 */
function replaceYamlPin(content: string, section: "catalog" | "overrides", pkg: string, nextValue: string | undefined, catalogName?: string): { text: string; changed: boolean; found: boolean; where?: string; wheres: string[] } {
  const eol = content.includes("\r\n") ? "\r\n" : "\n";
  const lines = content.split(/\r?\n/);
  let block: string | undefined;
  let blockLine = -1;
  let sub: string | undefined;
  let subLine = -1;
  let subIndent = Number.POSITIVE_INFINITY;
  let changed = false;
  let found = false;
  let where: string | undefined;
  const wheres: string[] = [];
  const escaped = pkg.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const keyPattern = new RegExp(`^(\\s+)(["']?${escaped}["']?):\\s*(.+?)\\s*$`);
  const subPattern = /^(\s+)["']?([^"'\s:]+)["']?:\s*(?:#.*)?$/;
  const indentOf = (line: string) => line.length - line.trimStart().length;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if (/^[^\s#]/.test(line)) {
      block = yamlBlockKey(line);
      blockLine = i;
      sub = undefined;
      subLine = -1;
      subIndent = Number.POSITIVE_INFINITY;
      continue;
    }
    if (!line.startsWith(" ")) continue;
    if (block === "catalogs") {
      const header = subPattern.exec(line);
      if (header && indentOf(line) <= subIndent) {
        sub = header[2];
        subLine = i;
        subIndent = indentOf(line);
        continue;
      }
    }
    const inSection = section === "overrides"
      ? block === "overrides"
      : catalogName !== undefined
        ? block === "catalogs" && sub === catalogName
        : block === "catalog" || (block === "catalogs" && sub === "default");
    if (!inSection) continue;
    const match = keyPattern.exec(line);
    if (!match) continue;
    found = true;
    where = block === "catalogs" ? `catalogs.${sub}` : block;
    if (nextValue === undefined) {
      if (where && !wheres.includes(where)) wheres.push(where);
      lines.splice(i, 1);
      changed = true;
      const headerLine = block === "catalogs" ? subLine : blockLine;
      const headerIndent = block === "catalogs" ? subIndent : 0;
      const hasRemaining = (from: number, maxIndent: number) => {
        for (let j = from + 1; j < lines.length; j++) {
          const rest = lines[j]!;
          if (!rest.trim() || rest.trimStart().startsWith("#")) continue;
          return indentOf(rest) > maxIndent;
        }
        return false;
      };
      if (headerLine >= 0 && !hasRemaining(headerLine, headerIndent)) {
        lines.splice(headerLine, 1);
        if (block === "catalogs" && blockLine >= 0 && !hasRemaining(blockLine, 0)) {
          lines.splice(blockLine, 1);
          if (blockLine > 0 && lines[blockLine - 1]?.trim() === "" && (lines[blockLine]?.trim() === "" || blockLine === lines.length)) {
            lines.splice(blockLine - 1, 1);
          }
        } else if (block !== "catalogs" && headerLine > 0 && lines[headerLine - 1]?.trim() === "" && (lines[headerLine]?.trim() === "" || headerLine === lines.length)) {
          lines.splice(headerLine - 1, 1);
        }
      }
    } else {
      const current = match[3]!.replace(/\s+#.*$/, "").replace(/^["']|["']$/g, "");
      if (current !== nextValue) {
        lines[i] = `${match[1]}${match[2]}: ${formatYamlScalar(nextValue)}`;
        changed = true;
        if (where && !wheres.includes(where)) wheres.push(where);
      }
      // No break: the default catalog can be spelled both `catalog:` and
      // `catalogs.default`, and every spelling's pin must move together.
      continue;
    }
    break;
  }
  return { text: lines.join(eol), changed, found, ...(wheres[0] ? { where: wheres[0] } : where ? { where } : {}), wheres };
}

/**
 * `content` with `pkg: value` under `section`, added at the section's end, or in a new section at the file's end, when the
 * section names no `pkg`; none when the section is there but not as a block of indented lines, as `overrides: {}` is.
 */
function addYamlPin(content: string, section: "overrides", pkg: string, value: string): string | undefined {
  if (replaceYamlPin(content, section, pkg, undefined).found) return content;
  const eol = content.includes("\r\n") ? "\r\n" : "\n";
  const lines = content.split(/\r?\n/);
  const start = lines.findIndex((line) => yamlBlockKey(line) === section);
  const entry = (indent: string) => `${indent}${formatYamlScalar(pkg)}: ${formatYamlScalar(value)}`;
  if (start < 0 && lines.some((line) => line.startsWith(`${section}:`))) return undefined;
  if (start < 0) return `${content.trimEnd()}${eol}${eol}${section}:${eol}${entry("  ")}${eol}`;
  let end = start + 1;
  while (end < lines.length && lines[end].startsWith(" ")) end++;
  lines.splice(end, 0, entry(/^\s+/.exec(lines[start + 1] ?? "")?.[0] ?? "  "));
  return lines.join(eol);
}

/** The overrides of the starter template's pnpm-workspace.yaml, the one list of them. */
function templateOverrides(assets: PackageAssets): (readonly [string, string])[] {
  if (!fs.existsSync(assets.templateWorkspace)) throw new Error(`Vibestack ${assets.version} has no ${assets.templateWorkspace}, the template workspace whose overrides an upgrade gives a project: reinstall vibestack`);
  const block = takeYamlBlock(fs.readFileSync(assets.templateWorkspace, "utf8").split(/\r?\n/), "overrides")?.body ?? [];
  return block.flatMap((line) => {
    const pin = /^\s+["']?([^"':\s]+)["']?:\s*["']?([^"'\s#]+)/.exec(line);
    return pin ? [[pin[1], pin[2]] as const] : [];
  });
}

/** Each workspace package directory as a path from the root, honoring pnpm-workspace.yaml / package.json workspaces. */
function memberDirectories(root: string): string[] {
  return workspaceMemberDirs(root);
}

function rewriteMemberVibestackSpecs(root: string, targetSpec: string, dryRun: boolean, bumped: string[]) {
  for (const member of memberDirectories(root)) {
    const pkgFile = path.join(root, member, "package.json");
    const json = JSON.parse(fs.readFileSync(pkgFile, "utf8")) as Record<string, Record<string, string> | undefined>;
    let changed = false;
    for (const field of ["devDependencies", "dependencies"] as const) {
      if (json[field] && "vibestack" in json[field] && json[field].vibestack !== targetSpec) {
        json[field].vibestack = targetSpec;
        changed = true;
        bumped.push(`${member}/package.json ${field}.vibestack -> ${targetSpec}`);
      }
    }
    if (changed && !dryRun) writeWhole(pkgFile, JSON.stringify(json, null, 2) + "\n");
  }
}

export function bumpVibestackSpec(root: string, targetSpec: string, dryRun: boolean, addIfMissing = true): string[] {
  const bumped: string[] = [];
  const allowCatalog = isCatalogAllowedVersion(targetSpec);
  const wsFile = path.join(root, "pnpm-workspace.yaml");
  const rootPkgFile = path.join(root, "package.json");
  const rootRef = fs.existsSync(rootPkgFile)
    ? (() => {
        try {
          const json = JSON.parse(fs.readFileSync(rootPkgFile, "utf8")) as Record<string, Record<string, string> | undefined>;
          return json.devDependencies?.vibestack ?? json.dependencies?.vibestack;
        } catch {
          return undefined;
        }
      })()
    : undefined;
  const named = typeof rootRef === "string" ? /^catalog:(.+)$/.exec(rootRef.trim())?.[1] : undefined;
  const catalogName = named === undefined || named === "default" ? undefined : named;
  // Every catalog a workspace manifest resolves vibestack through: the root
  // may sit on `catalog:tools` while a member sits on `catalog:`, and bumping
  // only the root's catalog would leave the member on the old pin.
  const catalogNames = new Set<string | undefined>();
  const collectCatalogRef = (pkgFile: string) => {
    try {
      const json = JSON.parse(fs.readFileSync(pkgFile, "utf8")) as Record<string, Record<string, string> | undefined>;
      const ref = json.devDependencies?.vibestack ?? json.dependencies?.vibestack;
      const name = typeof ref === "string" ? /^catalog:(.*)$/.exec(ref.trim())?.[1] : undefined;
      if (name !== undefined) catalogNames.add(name === "" || name === "default" ? undefined : name);
    } catch {
      /* unreadable manifest: no catalog ref to collect */
    }
  };
  collectCatalogRef(rootPkgFile);
  for (const member of memberDirectories(root)) collectCatalogRef(path.join(root, member, "package.json"));
  if (catalogNames.size === 0) catalogNames.add(catalogName);
  if (fs.existsSync(wsFile)) {
    const raw = fs.readFileSync(wsFile, "utf8");
    if (allowCatalog) {
      let text = raw;
      let foundAny = false;
      for (const name of catalogNames) {
        const updated = replaceYamlPin(text, "catalog", "vibestack", targetSpec, name);
        if (!updated.found) continue;
        foundAny = true;
        text = updated.text;
        for (const where of updated.wheres) bumped.push(`pnpm-workspace.yaml ${where}.vibestack -> ${targetSpec}`);
      }
      if (foundAny) {
        if (text !== raw && !dryRun) writeWhole(wsFile, text);
        return bumped;
      }
    } else {
      let text = raw;
      for (const name of catalogNames) {
        // Repeat: the default catalog's two spellings are removed one at a time.
        for (;;) {
          const removed = replaceYamlPin(text, "catalog", "vibestack", undefined, name);
          if (!removed.changed) break;
          text = removed.text;
          bumped.push(`pnpm-workspace.yaml ${removed.where ?? "catalog"}.vibestack removed`);
        }
      }
      if (text !== raw && !dryRun) writeWhole(wsFile, text);
    }
  }
  const pkgFile = path.join(root, "package.json");
  if (fs.existsSync(pkgFile)) {
    const json = JSON.parse(fs.readFileSync(pkgFile, "utf8")) as Record<string, Record<string, string> | undefined>;
    let updatedRoot = false;
    for (const field of ["devDependencies", "dependencies"] as const) {
      if (json[field] && "vibestack" in json[field]) {
        if (!allowCatalog || json[field].vibestack !== "catalog:") {
          if (json[field].vibestack !== targetSpec) {
            json[field].vibestack = targetSpec;
            if (!dryRun) writeWhole(pkgFile, JSON.stringify(json, null, 2) + "\n");
            bumped.push(`package.json ${field}.vibestack -> ${targetSpec}`);
          }
          updatedRoot = true;
          break;
        }
        updatedRoot = true;
        break;
      }
    }
    if (!updatedRoot && addIfMissing) {
      json.devDependencies = { ...(json.devDependencies ?? {}), vibestack: targetSpec };
      if (!dryRun) writeWhole(pkgFile, JSON.stringify(json, null, 2) + "\n");
      bumped.push(`package.json devDependencies.vibestack -> ${targetSpec}`);
    }
  }
  if (!allowCatalog && fs.existsSync(wsFile)) {
    rewriteMemberVibestackSpecs(root, targetSpec, dryRun, bumped);
  }
  return bumped;
}

/** An override released with Effect at its version, which an upgrade keeps at the Effect it pins; the others are the project's to move. */
const followsEffect = (pkg: string) => pkg.startsWith("@effect/");

function bumpStudioSpecIfDeclared(root: string, targetVersion: string, dryRun: boolean, bumped: string[]) {
  const bare = targetVersion.startsWith("v") ? targetVersion.slice(1) : targetVersion;
  if (!RELEASE_VERSION.test(bare)) return;
  const studioSpec = versionedReleaseTarballUrl("vibestack-studio", bare);
  const manifests = [path.join(root, "package.json"), ...memberDirectories(root).map((member) => path.join(root, member, "package.json"))];
  for (const pkgFile of manifests) {
    if (!fs.existsSync(pkgFile)) continue;
    const json = JSON.parse(fs.readFileSync(pkgFile, "utf8")) as Record<string, Record<string, string> | undefined>;
    let changed = false;
    for (const field of ["devDependencies", "dependencies"] as const) {
      if (json[field] && "vibestack-studio" in json[field] && json[field]["vibestack-studio"] !== studioSpec) {
        json[field]["vibestack-studio"] = studioSpec;
        changed = true;
        const rel = path.relative(root, pkgFile).split(path.sep).join("/");
        bumped.push(`${rel} ${field}.vibestack-studio -> ${studioSpec}`);
      }
    }
    if (changed && !dryRun) writeWhole(pkgFile, JSON.stringify(json, null, 2) + "\n");
  }
}

function alignPackageJsonPins(root: string, pkgFile: string, pins: Record<string, string>, dryRun: boolean, pinned: string[]) {
  if (!fs.existsSync(pkgFile)) return;
  const json = JSON.parse(fs.readFileSync(pkgFile, "utf8")) as Record<string, any>;
  const rel = path.relative(root, pkgFile).split(path.sep).join("/");
  const prefix = rel === "package.json" ? "" : `${rel} `;
  let modified = false;
  for (const field of ["dependencies", "devDependencies"] as const) {
    if (!json[field]) continue;
    for (const pkg of ALIGNED_PINS) {
      const cur = json[field][pkg];
      if (cur && cur !== "catalog:" && pins[pkg] && cur !== pins[pkg]) {
        json[field][pkg] = pins[pkg];
        modified = true;
        pinned.push(`${prefix}${field}.${pkg} -> ${pins[pkg]}`);
      }
    }
  }
  if (modified && !dryRun) writeWhole(pkgFile, JSON.stringify(json, null, 2) + "\n");
}

function alignToolchainPins(root: string, assets: PackageAssets, dryRun: boolean): string[] {
  const pins = toolchainPins(assets);
  const pinned: string[] = [];
  const wsFile = path.join(root, "pnpm-workspace.yaml");
  if (fs.existsSync(wsFile)) {
    let raw = fs.readFileSync(wsFile, "utf8");
    let modified = false;
    for (const pkg of ALIGNED_PINS) {
      if (!pins[pkg]) continue;
      const next = replaceYamlPin(raw, "catalog", pkg, pins[pkg]);
      if (next.changed) {
        raw = next.text;
        modified = true;
        pinned.push(`${next.where ?? "catalog"}.${pkg} -> ${pins[pkg]}`);
      }
    }
    for (const [pkg] of pins.effect ? templateOverrides(assets).filter(([pkg]) => followsEffect(pkg)) : []) {
      const next = replaceYamlPin(raw, "overrides", pkg, pins.effect);
      if (next.changed) {
        raw = next.text;
        modified = true;
        pinned.push(`overrides.${pkg} -> ${pins.effect}`);
      }
    }
    if (modified && !dryRun) writeWhole(wsFile, raw);
  }
  alignPackageJsonPins(root, path.join(root, "package.json"), pins, dryRun, pinned);
  if (fs.existsSync(wsFile)) {
    for (const member of memberDirectories(root)) {
      alignPackageJsonPins(root, path.join(root, member, "package.json"), pins, dryRun, pinned);
    }
  }
  return pinned;
}

/** A top-level block of pnpm-workspace.yaml, taken out of `lines` with the blank line before it: where it stood and its indented lines. */
function takeYamlBlock(lines: string[], key: string): { at: number; body: string[] } | undefined {
  const start = lines.findIndex((line) => yamlBlockKey(line) === key);
  if (start < 0) return undefined;
  let end = start + 1;
  while (end < lines.length && (/^\s/.test(lines[end]) || lines[end].trim() === "")) end++;
  while (end > start + 1 && lines[end - 1].trim() === "") end--;
  const at = start > 0 && lines[start - 1].trim() === "" ? start - 1 : start;
  return { at, body: lines.splice(at, end - at).slice(start - at + 1) };
}

const yamlName = (line: string) => /^\s+(?:-\s+)?["']?([^"':\s]+)["']?/.exec(line)?.[1];

/**
 * pnpm-workspace.yaml with an `allowBuilds:` map, which pnpm 10.24 ignores, rewritten as the lists it reads: a package allowed
 * to build joins `onlyBuiltDependencies` and one refused joins `ignoredBuiltDependencies`, beside what those lists held.
 */
function builtDependencyLists(raw: string): string | undefined {
  const eol = raw.includes("\r\n") ? "\r\n" : "\n";
  const lines = raw.split(/\r?\n/);
  if (!lines.some((line) => yamlBlockKey(line) === "allowBuilds")) return undefined;
  const listed = (key: string) => (takeYamlBlock(lines, key)?.body ?? []).flatMap((line) => yamlName(line) ?? []);
  const only = new Set(listed("onlyBuiltDependencies"));
  const ignored = new Set(listed("ignoredBuiltDependencies"));
  const allow = takeYamlBlock(lines, "allowBuilds")!;
  for (const line of allow.body) {
    const name = yamlName(line);
    const allowed = /:\s*(true|false)\s*$/.exec(line)?.[1];
    if (name && allowed) (allowed === "true" ? only : ignored).add(name);
  }
  const block = (key: string, names: Set<string>) => names.size ? ["", `${key}:`, ...[...names].sort().map((name) => `  - ${formatYamlScalar(name)}`)] : [];
  const lists = [...block("onlyBuiltDependencies", only), ...block("ignoredBuiltDependencies", ignored)];
  lines.splice(allow.at, 0, ...(allow.at === 0 ? lists.slice(1) : lists));
  return lines.join(eol);
}

/** The last release whose workspace roots lack what `repairWorkspaceRoot` adds; a root a later one made or upgraded is never repaired. */
const UNREPAIRED_THROUGH = [0, 3, 2];

/**
 * What a workspace root made before 0.3.3 lacks, each change named: build permissions pnpm reads and, in VibeLang mode,
 * the template's overrides it names no pin for and `vibelang-runtime`, which the root's generated `.effect.vibe` code
 * imports. It only adds what is missing, so a second run changes nothing and a pin the root names stays. Overrides
 * written other than as a block of indented lines are left as they are, with a warning naming what they lack.
 */
function repairWorkspaceRoot(root: string, assets: PackageAssets, mode: VibestackMode, dryRun: boolean, warn: (message: string) => void): string[] {
  const wsFile = path.join(root, "pnpm-workspace.yaml");
  const pkgFile = path.join(root, "package.json");
  if (!fs.existsSync(wsFile) || !fs.existsSync(pkgFile)) return [];
  const repaired: string[] = [];
  const raw = fs.readFileSync(wsFile, "utf8");
  let text = builtDependencyLists(raw) ?? raw;
  if (text !== raw) repaired.push("pnpm-workspace.yaml allowBuilds -> onlyBuiltDependencies, ignoredBuiltDependencies");
  const unadded: string[] = [];
  for (const [pkg, pin] of mode === "vibelang" ? templateOverrides(assets) : []) {
    const next = addYamlPin(text, "overrides", pkg, pin);
    if (next === undefined) unadded.push(`${pkg}: ${pin}`);
    else if (next !== text) repaired.push(`pnpm-workspace.yaml overrides.${pkg} -> ${pin}`);
    text = next ?? text;
  }
  if (unadded.length) warn(`pnpm-workspace.yaml: overrides is not a block of indented lines, so it was left as it is; add ${unadded.join(", ")} to it`);
  if (text !== raw && !dryRun) writeWhole(wsFile, text);
  const json = JSON.parse(fs.readFileSync(pkgFile, "utf8")) as Record<string, any>;
  const gen = path.join(root, "gen");
  const generatesEffect = fs.existsSync(path.join(root, "spec")) || (fs.existsSync(gen) && fs.readdirSync(gen).some((file) => file.endsWith(".effect.vibe")));
  const pin = replaceYamlPin(raw, "catalog", "vibelang-runtime", undefined).found ? "catalog:" : toolchainPins(assets)["vibelang-runtime"];
  if (mode === "vibelang" && generatesEffect && pin && !("vibelang-runtime" in { ...json.dependencies, ...json.devDependencies })) {
    json.devDependencies = { ...json.devDependencies, "vibelang-runtime": pin };
    if (!dryRun) writeWhole(pkgFile, JSON.stringify(json, null, 2) + "\n");
    repaired.push(`package.json devDependencies.vibelang-runtime -> ${pin}`);
  }
  return repaired;
}

/** The last release a project may come from without having been told that `signOff` defaults to false since 0.3.0. */
const SIGN_OFF_NOTICE_THROUGH = [0, 3, 0];
const signOffNotice = (trees: string[]) => {
  const names = trees.map((tree) => (tree === "." ? "this project" : tree));
  const one = names.length === 1;
  return `signOff now defaults to false: ${names.join(" and ")} ${one ? "records reviews in its" : "record reviews in their"} spec lock.json and name${one ? "s" : ""} no "signOff", so \`pnpm check\` now records each review itself once every other stage passes, and \`pnpm accept\` is no longer asked for. To keep signing off each review with \`pnpm accept\`, set "signOff": true in ${one ? "its" : "each one's"} vibestack.json (or under "vibestack" in its package.json).`;
};

const releaseParts = (version: string) => version.replace(/^v/, "").split(/[-+]/)[0].split(".").map(Number);
const atMost = (version: string, limit: number[]) => {
  const parts = releaseParts(version);
  const at = limit.findIndex((part, i) => (parts[i] ?? 0) !== part);
  return at < 0 || (parts[at] ?? 0) < limit[at];
};

/**
 * The root, then each workspace package with a spec tree and a check of its own, that has reviews recorded in its ledger
 * and names no `signOff`: a check there, without a sign-off, now records them itself. An unreadable configuration or
 * ledger records none.
 */
function recordsReviewsUnchosen(root: string): string[] {
  return [".", ...memberDirectories(root)].filter((tree) => {
    const at = path.join(root, tree);
    try {
      const lock = readReviewLock(at);
      return !choosesSignOff(at) && (Object.values(lock.specs).some((rules) => Object.keys(rules).length > 0) || Object.keys(lock.contracts).length > 0);
    } catch {
      return false;
    }
  });
}

function pruneEmptyDirs(root: string, startDir: string) {
  let dir = startDir;
  const stop = path.join(root, ".agents");
  while (dir.startsWith(stop + path.sep)) {
    try {
      if (fs.readdirSync(dir).length > 0) break;
      fs.rmdirSync(dir);
    } catch { break; }
    dir = path.dirname(dir);
  }
}

function resolveSafeManifestTarget(root: string, rel: string): string | undefined {
  const normalized = rel.replaceAll("\\", "/");
  if (!normalized || normalized.startsWith("/") || normalized.split("/").includes("..")) return undefined;
  const resolvedRoot = path.resolve(root);
  const target = path.resolve(resolvedRoot, rel);
  const relative = path.relative(resolvedRoot, target);
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) return undefined;
  return target;
}

async function fetchAndExtractReleasePackage(root: string, version: string): Promise<{ dir?: string; tempDir?: string }> {
  const localCandidate = path.resolve(root, version);
  if (fs.existsSync(localCandidate)) {
    const stat = fs.statSync(localCandidate);
    if (stat.isDirectory()) {
      const local = resolveLocalPackage(root, version);
      if (local.dir) return { dir: local.dir };
    }
    if (stat.isFile()) {
      const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-upgrade-"));
      try {
        const extracted = await exec("tar", ["-xzf", localCandidate, "-C", tempDir], root);
        if (extracted.status !== 0 || extracted.stopped) {
          throw new Error(`failed to extract ${localCandidate}: ${extracted.stderr || extracted.stdout || extracted.stopped}`);
        }
        const pkgDir = fs.existsSync(path.join(tempDir, "package", "package.json")) ? path.join(tempDir, "package") : tempDir;
        if (!fs.existsSync(path.join(pkgDir, "package.json"))) {
          throw new Error(`tarball ${localCandidate} does not contain a vibestack package.json`);
        }
        return { dir: pkgDir, tempDir };
      } catch (error) {
        fs.rmSync(tempDir, { recursive: true, force: true });
        throw error;
      }
    }
  }
  const currentAssets = resolvePackageAssets();
  const bare = version.replace(/^v/, "");
  if (RELEASE_VERSION.test(version) && bare === currentAssets.version) {
    return {};
  }
  const spec = await resolveReleaseSpec(version);
  if (!/^https?:\/\//i.test(spec)) {
    throw new Error(`upgrade ${version}: unsupported release specifier on a non-Node repository (pass a release version, URL, or --from <path>)`);
  }
  const response = await fetch(spec, { redirect: "follow", signal: AbortSignal.timeout(LATEST_RELEASE_TIMEOUT_MS) }).catch((error: unknown) => {
    const why = error instanceof Error ? error.message : String(error);
    throw new Error(`failed to download Vibestack ${version} from ${spec}: ${why}`, { cause: error });
  });
  if (!response.ok) {
    throw new Error(`failed to download Vibestack ${version} from ${spec}: HTTP ${response.status}`);
  }
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-upgrade-"));
  try {
    const tgzPath = path.join(tempDir, "vibestack.tgz");
    fs.writeFileSync(tgzPath, Buffer.from(await response.arrayBuffer()));
    const extracted = await exec("tar", ["-xzf", tgzPath, "-C", tempDir], root);
    if (extracted.status !== 0 || extracted.stopped) {
      throw new Error(`failed to extract ${spec}: ${extracted.stderr || extracted.stdout || extracted.stopped}`);
    }
    const pkgDir = fs.existsSync(path.join(tempDir, "package", "package.json")) ? path.join(tempDir, "package") : tempDir;
    if (!fs.existsSync(path.join(pkgDir, "package.json"))) {
      throw new Error(`downloaded archive ${spec} does not contain a vibestack package.json`);
    }
    return { dir: pkgDir, tempDir };
  } catch (error) {
    fs.rmSync(tempDir, { recursive: true, force: true });
    throw error;
  }
}

function readHandedOffList(envVar: string): string[] {
  const raw = process.env[envVar];
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === "string") : [];
  } catch {
    return [];
  }
}

function resolveInstalledEntry(installedPkgDir: string): string | undefined {
  for (const rel of ["dist/spec.js", "bin/spec.js", "src/spec.ts"]) {
    const candidate = path.join(installedPkgDir, rel);
    if (fs.existsSync(candidate)) return candidate;
  }
  return undefined;
}

function updateCachedLatestAfterUpgrade(version: string, upgradedToLatest: boolean) {
  const parsed = parseSemver(version);
  if (!parsed) return;
  const cacheFile = defaultVersionCachePath();
  const existing = readVersionCache(cacheFile);
  const existingParsed = existing?.latest ? parseSemver(existing.latest) : undefined;
  if (upgradedToLatest || !existingParsed || compareSemver(parsed, existingParsed) >= 0) {
    writeVersionCache(cacheFile, { latest: parsed.raw, checkedAt: Date.now() });
  }
}

export async function upgradeProject(root: string, options: UpgradeOptions = {}): Promise<UpgradeResult> {
  const dryRun = Boolean(options.dryRun);
  const force = Boolean(options.force);
  const finish = Boolean(options.finish);
  const warn = options.warn ?? ((message: string) => console.warn(`note: ${message}`));
  const detected = detectProjectVibestack(root);
  if (detected.mode === "authoring") {
    throw new Error("cannot run `vibestack upgrade` inside the Vibestack authoring repository itself");
  }
  if (detected.mode === "vendored") {
    throw new Error("this repository vendors Vibestack under vibestack/ instead of installing the vibestack package; remove vibestack/, install the released vibestack tarball in package.json, and then run `pnpm exec vibestack upgrade`");
  }

  const prevManifest = readManifest(root);
  const fromVersion = options.fromVersion ?? prevManifest?.version;
  const bumped: string[] = finish ? readHandedOffList("VIBESTACK_UPGRADE_BUMPED") : [];
  const handedOffPreRepaired: string[] = finish ? readHandedOffList("VIBESTACK_UPGRADE_PRE_REPAIRED") : [];
  const nonJsLang = detectNonJsTarget(root);
  const isNonJs = nonJsLang !== undefined;
  const hasNode = hasNodeManifest(root);
  const upgradedToLatest = !options.from && (!options.version || options.version === "latest");

  let localSourceDir: string | undefined;
  let tempExtractDir: string | undefined;
  try {
    if (!finish) {
      if (options.from) {
        const local = resolveLocalPackage(root, options.from);
        localSourceDir = local.dir;
        if (hasNode) bumped.push(...bumpVibestackSpec(root, local.spec, dryRun, !isNonJs));
      } else if (hasNode) {
        const spec = await resolveReleaseSpec(options.version);
        bumped.push(...bumpVibestackSpec(root, spec, dryRun, !isNonJs));
        const versionFromSpec = /\/vibestack-([^/]+)\.tgz$/.exec(spec)?.[1];
        if (versionFromSpec) bumpStudioSpecIfDeclared(root, versionFromSpec, dryRun, bumped);
      } else if (options.version) {
        const fetched = await fetchAndExtractReleasePackage(root, options.version);
        localSourceDir = fetched.dir;
        tempExtractDir = fetched.tempDir;
      }
    }
    const config = loadConfig(root);
    const needsRepair = !isNonJs && hasNode && (!fromVersion || atMost(fromVersion, UNREPAIRED_THROUGH));
    const preAssets = resolvePackageAssets(localSourceDir);
    const preRepaired = finish ? handedOffPreRepaired : (needsRepair ? repairWorkspaceRoot(root, preAssets, config.mode, dryRun, warn) : []);

    if (!finish && !dryRun && (bumped.length > 0 || preRepaired.length > 0)) {
      const installed = await exec("pnpm", ["install"], root);
      if (installed.status !== 0 || installed.stopped) {
        throw new Error(`pnpm install failed: ${installed.stderr || installed.stdout || installed.stopped}`);
      }
    }

    const installedPkgDir = path.join(root, "node_modules", "vibestack");
    if (!finish && !dryRun && bumped.length > 0 && fs.existsSync(path.join(installedPkgDir, "package.json"))) {
      const currentPkgDir = path.resolve(import.meta.dirname, "..");
      const installedReal = fs.realpathSync(installedPkgDir);
      const currentReal = fs.existsSync(currentPkgDir) ? fs.realpathSync(currentPkgDir) : currentPkgDir;
      const installedEntry = installedReal !== currentReal ? resolveInstalledEntry(installedPkgDir) : undefined;
      if (installedEntry) {
        const finishArgs = [
          installedEntry,
          "upgrade",
          "--finish",
          ...(force ? ["--force"] : []),
          ...(fromVersion ? ["--from-version", fromVersion] : []),
        ];
        const handoff = spawnSync(process.execPath, finishArgs, {
          cwd: root,
          stdio: "inherit",
          env: {
            ...process.env,
            VIBESTACK_UPGRADE_BUMPED: JSON.stringify(bumped),
            VIBESTACK_UPGRADE_PRE_REPAIRED: JSON.stringify(preRepaired),
          },
        });
        if (handoff.error) throw handoff.error;
        const installedPkg = JSON.parse(fs.readFileSync(path.join(installedPkgDir, "package.json"), "utf8")) as { version?: string };
        return {
          fromVersion,
          toVersion: installedPkg.version ?? preAssets.version,
          dryRun: false,
          handedOff: true,
          bumped,
          added: [],
          updated: [],
          removed: [],
          conflicts: [],
          pinned: preRepaired,
          linked: [],
          doctor: (handoff.status ?? 1) === 0 ? undefined : { ok: false, checks: [] },
        };
      }
    }

    const assetBase = localSourceDir ?? (fs.existsSync(path.join(installedPkgDir, "package.json")) ? installedPkgDir : undefined);
    const assets = resolvePackageAssets(assetBase);
    if (!hasNode && options.version && prevManifest?.version !== assets.version) {
      bumped.push(`vibestack -> ${assets.version}`);
    }
    const postRepaired = !dryRun && needsRepair ? repairWorkspaceRoot(root, assets, config.mode, false, warn) : [];
    const repaired = [...new Set([...preRepaired, ...postRepaired])];
    const skillFilter = makeSkillFilter(root, isNonJs, config.mode);
    const managed = collectManagedAssets(assets, skillFilter);
    const prevFiles = prevManifest?.files ?? {};
    const nextFiles: Record<string, string> = {};

    const added: string[] = [];
    const updated: string[] = [];
    const removed: string[] = [];
    const conflicts: string[] = [];

    for (const [rel, content] of managed) {
      const target = resolveSafeManifestTarget(root, rel);
      if (!target) continue;
      const nextHash = sha256(content);
      const prevHash = prevFiles[rel];
      const stat = fs.lstatSync(target, { throwIfNoEntry: false });
      if (!stat) {
        if (!dryRun) writeWhole(target, content);
        added.push(rel);
        nextFiles[rel] = nextHash;
        continue;
      }
      if (!stat.isFile()) {
        conflicts.push(rel);
        if (prevHash) nextFiles[rel] = prevHash;
        warn(`Preserved non-file ${rel} (expected a regular file)`);
        continue;
      }
      const currentHash = sha256(fs.readFileSync(target));
      if (currentHash === nextHash) {
        nextFiles[rel] = nextHash;
        continue;
      }
      const unmodified = prevHash !== undefined && currentHash === prevHash;
      if (unmodified || force) {
        if (!dryRun) writeWhole(target, content);
        updated.push(rel);
        nextFiles[rel] = nextHash;
      } else {
        conflicts.push(rel);
        nextFiles[rel] = prevHash ?? currentHash;
        warn(`Preserved locally modified ${rel} (pass --force to overwrite)`);
      }
    }

    for (const [rel, prevHash] of Object.entries(prevFiles)) {
      if (managed.has(rel)) continue;
      const target = resolveSafeManifestTarget(root, rel);
      if (!target) {
        warn(`Ignored unsafe manifest path ${rel}`);
        continue;
      }
      const stat = fs.lstatSync(target, { throwIfNoEntry: false });
      if (!stat) continue;
      if (!stat.isFile()) {
        conflicts.push(`${rel} (obsolete upstream, non-file preserved)`);
        nextFiles[rel] = prevHash;
        warn(`Preserved non-file ${rel}`);
        continue;
      }
      const currentHash = sha256(fs.readFileSync(target));
      if (currentHash === prevHash || force) {
        if (!dryRun) {
          fs.rmSync(target, { force: true });
          pruneEmptyDirs(root, path.dirname(target));
        }
        removed.push(rel);
      } else {
        conflicts.push(`${rel} (obsolete upstream, locally modified)`);
        nextFiles[rel] = prevHash;
        warn(`Preserved obsolete locally modified ${rel} (pass --force to remove)`);
      }
    }

    const procedure = agentsProcedureFor(assets, nonJsLang);
    if (procedure !== undefined) {
      if (updateMarkedBlock(path.join(root, "AGENTS.md"), "<!-- vibestack:start -->", "<!-- vibestack:end -->", procedure, dryRun)) {
        updated.push("AGENTS.md (Vibestack instructions)");
      }
    }
    if (updateGitignore(root, dryRun)) updated.push(".gitignore");
    if (!dryRun && fs.lstatSync(path.join(root, SKILL_ROOT), { throwIfNoEntry: false })?.isDirectory()) updated.push(...linkAgentHooks(root, warn));

    if (!dryRun) writeManifest(root, { version: assets.version, files: nextFiles });

    const aligned = !isNonJs && hasNode && config.mode === "vibelang" ? alignToolchainPins(root, assets, dryRun) : [];
    if (!dryRun && (postRepaired.length > 0 || aligned.length > 0)) {
      const synced = await exec("pnpm", ["install"], root);
      if (synced.status !== 0 || synced.stopped) {
        warn(`pnpm install after catalog pin update exited ${synced.status}`);
      }
    }

    const unchosen = !fromVersion || atMost(fromVersion, SIGN_OFF_NOTICE_THROUGH) ? recordsReviewsUnchosen(root) : [];
    if (unchosen.length) warn(signOffNotice(unchosen));

    if (!dryRun) updateCachedLatestAfterUpgrade(assets.version, upgradedToLatest);

    const linked = dryRun ? [] : linkProjectAgents(root, warn);
    const doctorReport = dryRun ? undefined : await doctor(root);

    return {
      fromVersion,
      toVersion: assets.version,
      dryRun,
      bumped,
      added,
      updated,
      removed,
      conflicts,
      pinned: [...repaired, ...aligned],
      linked,
      doctor: doctorReport,
    };
  } finally {
    if (tempExtractDir) fs.rmSync(tempExtractDir, { recursive: true, force: true });
  }
}

/**
 * `vibestack link`: the agents' links, after repairing a workspace root that a release before 0.3.3 made or last upgraded,
 * which is where such a release's upgrade leaves it when it installs this one and pnpm runs the root's postinstall link.
 * The install that follows a repair brings node_modules in step; the link it runs finds nothing left to repair.
 */
export function linkAgents(root: string, warn: (message: string) => void): string[] {
  const assets = resolvePackageAssets();
  const manifest = readManifest(root);
  const repaired = detectNonJsTarget(root) === undefined && hasNodeManifest(root) && manifest && atMost(manifest.version, UNREPAIRED_THROUGH)
    ? repairWorkspaceRoot(root, assets, loadConfig(root).mode, false, warn)
    : [];
  if (repaired.length > 0) {
    warn(`Vibestack ${assets.version} repaired ${repaired.join(", ")}; running pnpm install`);
    const installed = spawnSync("pnpm", ["install"], { cwd: root, stdio: "inherit", shell: process.platform === "win32" });
    if (installed.status !== 0) warn(`pnpm install after that repair exited ${installed.status ?? installed.error?.message}: run pnpm install`);
  }
  return linkProjectAgents(root, warn);
}

export function formatUpgradeResult(result: UpgradeResult): string {
  const lines: string[] = [];
  const prefix = result.dryRun ? "[dry-run] " : "";
  lines.push(`${prefix}vibestack upgrade ${result.fromVersion ? `${result.fromVersion} -> ` : ""}${result.toVersion}`);
  if (result.bumped.length) lines.push(`  bumped: ${result.bumped.join(", ")}`);
  if (result.added.length) lines.push(`  added (${result.added.length}): ${result.added.join(", ")}`);
  if (result.updated.length) lines.push(`  updated (${result.updated.length}): ${result.updated.join(", ")}`);
  if (result.removed.length) lines.push(`  removed (${result.removed.length}): ${result.removed.join(", ")}`);
  if (result.pinned.length) lines.push(`  aligned pins: ${result.pinned.join(", ")}`);
  if (result.conflicts.length) lines.push(`  conflicts preserved (${result.conflicts.length}): ${result.conflicts.join(", ")}`);
  if (result.linked.length) lines.push(`  linked (${result.linked.length}): ${result.linked.join(", ")}`);
  if (!result.bumped.length && !result.added.length && !result.updated.length && !result.removed.length && !result.pinned.length && !result.conflicts.length) {
    lines.push("  everything is already up to date");
  }
  if (result.doctor) {
    lines.push("");
    lines.push(formatDoctorReport(result.doctor));
  }
  return lines.join("\n");
}
