import fs from "node:fs";
import path from "node:path";

export type VibestackMode = "vibelang" | "typescript" | "specs-only";
export type TargetLang = "vibelang" | "ts" | "rust" | "python" | "solidity" | "solana" | "swift" | "kotlin" | "specs-only";
export type TsRuntime = "effect" | "plain";
type OwnerRuntimeDefault = TsRuntime | "legacy-ts";
export type TypesStageMode = "auto" | "vibelang" | "tsc" | "cargo" | "pyright" | "basedpyright" | "ty" | "mypy" | "forge" | "anchor" | "swift" | "kotlin" | "gradle" | "skip";
export type TestsStageMode = "auto" | "vitest" | "cargo" | "pytest" | "forge" | "swift" | "kotlin" | "gradle" | "custom" | "skip";
export type ExploreStageMode = "auto" | "skip";
export type VerifyStageMode = "none" | "kani" | "verus" | "halmos" | "kontrol" | "slither" | "aderyn" | "audit" | "crosshair" | "custom";
export type FormatStageMode = "auto" | "skip";
export type AuditStageMode = "auto" | "skip";

export interface OwnerFacesConfig {
  effect?: boolean;
  store?: boolean;
  react?: boolean;
  uniffi?: boolean;
  hypothesis?: boolean;
  proptest?: boolean;
}

export interface OwnerExploreConfig {
  command?: string;
  url?: string;
  page?: string;
  spec?: string;
  readyPath?: string;
}

export interface OwnerStagesConfig {
  types?: TypesStageMode;
  tests?: TestsStageMode;
  explore?: ExploreStageMode;
  verify?: VerifyStageMode;
  format?: FormatStageMode;
  audit?: AuditStageMode;
}

export type VibestackStagesConfig = OwnerStagesConfig;

export interface DriverConfig {
  command: string;
  timeoutMs?: number;
  cache?: boolean;
  keys?: string[];
  probeRaw?: boolean;
  cwd?: string;
}

export type OwnerDriverEntry = string | DriverConfig;

export interface OwnerTargetConfig {
  dir: string;
  lang?: TargetLang;
  targets?: TargetLang[];
  runtime?: TsRuntime;
  faces?: OwnerFacesConfig;
  stages?: OwnerStagesConfig;
  drivers?: Record<string, OwnerDriverEntry>;
  explore?: OwnerExploreConfig;
  verify?: VerifyStageMode;
  testCommand?: string;
  verifyCommand?: string;
}

export interface VibestackDefaultsConfig {
  lang?: TargetLang;
  runtime?: TsRuntime;
  faces?: OwnerFacesConfig;
  stages?: OwnerStagesConfig;
}

export interface VibestackStudioConfig {
  dev?: string;
  build?: string;
  check?: string;
}

export interface VibestackSpecConfig {
  dir?: string;
  exclude?: string[];
  owners?: Record<string, string | OwnerTargetConfig>;
}

export interface VibestackConfig {
  mode?: VibestackMode;
  defaults?: VibestackDefaultsConfig;
  spec?: VibestackSpecConfig;
  cacheDir?: string;
  stages?: OwnerStagesConfig;
  drivers?: Record<string, OwnerDriverEntry>;
  explore?: OwnerExploreConfig;
  studio?: VibestackStudioConfig;
  signOff?: boolean;
  remote?: Record<string, unknown>;
}

export interface ResolvedDriverConfig {
  command: string;
  timeoutMs: number;
  cache: boolean;
  keys?: string[];
  probeRaw: boolean;
  cwd: string;
}

export interface ResolvedOwnerConfig {
  area: string;
  dir: string;
  lang: TargetLang;
  targets: TargetLang[];
  runtime: TsRuntime;
  faces: {
    effect: boolean;
    store: boolean;
    react: boolean | "auto";
    uniffi: boolean;
    hypothesis: boolean;
    proptest?: boolean;
  };
  stages: {
    types: Exclude<TypesStageMode, "auto">;
    tests: Exclude<TestsStageMode, "auto">;
    explore: ExploreStageMode;
    verify: VerifyStageMode;
    format?: FormatStageMode;
    audit?: AuditStageMode;
  };
  drivers: Record<string, ResolvedDriverConfig>;
  explore?: OwnerExploreConfig;
  testCommand?: string;
  verifyCommand?: string;
}

export interface ResolvedVibestackConfig {
  mode: VibestackMode;
  defaults: {
    lang: TargetLang;
    runtime: TsRuntime;
  };
  spec: {
    dir: string;
    exclude: string[];
    owners: Record<string, string>;
    ownerConfigs: Record<string, ResolvedOwnerConfig>;
  };
  rootOwner: ResolvedOwnerConfig;
  cacheDir: string;
  stages: {
    types: TypesStageMode;
    tests: TestsStageMode;
    explore: ExploreStageMode;
    verify: VerifyStageMode;
    format?: FormatStageMode;
    audit?: AuditStageMode;
  };
  explore?: OwnerExploreConfig;
  studio: VibestackStudioConfig;
  signOff: boolean;
}

export const OWNER_MANIFEST_FILES = [
  "package.json",
  "Anchor.toml",
  "foundry.toml",
  "Cargo.toml",
  "pyproject.toml",
  "Package.swift",
  "build.gradle.kts",
  "build.gradle",
] as const;

const MODES = new Set<string>(["vibelang", "typescript", "specs-only"]);
const TARGET_LANGS = new Set<string>(["vibelang", "ts", "rust", "python", "solidity", "solana", "swift", "kotlin", "specs-only"]);
const TS_RUNTIMES = new Set<string>(["effect", "plain"]);
const TYPES_MODES = new Set<string>(["auto", "vibelang", "tsc", "cargo", "pyright", "basedpyright", "ty", "mypy", "forge", "anchor", "swift", "kotlin", "gradle", "skip"]);
const TESTS_MODES = new Set<string>(["auto", "vitest", "cargo", "pytest", "forge", "swift", "kotlin", "gradle", "custom", "skip"]);
const EXPLORE_MODES = new Set<string>(["auto", "skip"]);
const VERIFY_MODES = new Set<string>(["none", "kani", "verus", "halmos", "kontrol", "slither", "aderyn", "audit", "crosshair", "custom"]);
const FORMAT_MODES = new Set<string>(["auto", "skip"]);
const AUDIT_MODES = new Set<string>(["auto", "skip"]);

const DEFAULT_DRIVER_TIMEOUT_MS = 10_000;
const MAX_DRIVER_TIMEOUT_MS = 300_000;

const SPEC_AREA = /^[a-z][A-Za-z0-9]*$/;
const OWNER_SEGMENT = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const RESERVED_OWNER_ROOTS = new Set([".git", "node_modules", "gen", ".spec-cache", ".cache", ".studio", ".turbo"]);

export function detectOwnerLang(dir: string): TargetLang | undefined {
  if (fs.existsSync(path.join(dir, "Anchor.toml"))) return "solana";
  if (fs.existsSync(path.join(dir, "foundry.toml"))) return "solidity";
  if (fs.existsSync(path.join(dir, "Cargo.toml"))) return "rust";
  if (fs.existsSync(path.join(dir, "pyproject.toml"))) return "python";
  if (fs.existsSync(path.join(dir, "Package.swift"))) return "swift";
  if (fs.existsSync(path.join(dir, "build.gradle.kts")) || fs.existsSync(path.join(dir, "build.gradle"))) return "kotlin";
  return undefined;
}

export function defineConfig(config: VibestackConfig): VibestackConfig {
  return config;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeRelativeDir(value: unknown, field: string, source: string): string {
  if (typeof value !== "string" || !value.trim() || value.includes("\0")) {
    throw new Error(`${source}: ${field} must be a non-empty relative path`);
  }
  const posix = value.trim().replaceAll("\\", "/").replace(/^(?:\.\/)+/, "").replace(/\/+$/, "");
  const segments = posix.split("/");
  if (!posix || posix.startsWith("/") || /^[A-Za-z]:/.test(posix) || segments.some((seg) => seg === "" || seg === "." || seg === "..")) {
    throw new Error(`${source}: ${field} must stay within the project root`);
  }
  return posix;
}

function normalizeDriverCwd(value: unknown, field: string, source: string): string {
  if (typeof value !== "string" || !value.trim() || value.includes("\0")) {
    throw new Error(`${source}: ${field} must be a relative path`);
  }
  const trimmed = value.trim().replaceAll("\\", "/");
  if (trimmed === "." || trimmed === "./") return ".";
  return normalizeRelativeDir(trimmed, field, source);
}

export function validateOwnerDir(value: unknown, field: string, source: string, specDir = "spec"): string {
  if (typeof value === "string") {
    const trimmed = value.trim().replaceAll("\\", "/");
    if (trimmed === "." || trimmed === "./") return "";
  }
  const dir = normalizeRelativeDir(value, field, source);
  const segments = dir.split("/");
  if (segments.some((seg) => !OWNER_SEGMENT.test(seg))) {
    throw new Error(`${source}: ${field} contains an invalid path segment: ${dir}`);
  }
  if (RESERVED_OWNER_ROOTS.has(segments[0]) || dir === specDir || dir.startsWith(`${specDir}/`) || specDir.startsWith(`${dir}/`)) {
    throw new Error(`${source}: ${field} cannot point to reserved directory ${dir}`);
  }
  return dir;
}

function readJsonFile(file: string): unknown {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (error) {
    throw new Error(`${file}: ${(error as Error).message}`, { cause: error });
  }
}

function parseNonEmptyString(value: unknown, field: string, source: string): string {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`${source}: ${field} must be a non-empty string`);
  }
  return value.trim();
}

function parseTargetLang(value: unknown, field: string, source: string): TargetLang {
  if (typeof value !== "string" || !TARGET_LANGS.has(value)) {
    throw new Error(`${source}: ${field} must be one of ${[...TARGET_LANGS].join(", ")}`);
  }
  return value as TargetLang;
}

function parseTsRuntime(value: unknown, field: string, source: string): TsRuntime {
  if (typeof value !== "string" || !TS_RUNTIMES.has(value)) {
    throw new Error(`${source}: ${field} must be "effect" or "plain"`);
  }
  return value as TsRuntime;
}

function parseFaces(raw: unknown, field: string, source: string): OwnerFacesConfig {
  if (!isRecord(raw)) throw new Error(`${source}: ${field} must be an object`);
  const faces: OwnerFacesConfig = {};
  for (const key of ["effect", "store", "react", "uniffi", "hypothesis", "proptest"] as const) {
    if (raw[key] !== undefined) {
      if (typeof raw[key] !== "boolean") throw new Error(`${source}: ${field}.${key} must be true or false`);
      faces[key] = raw[key];
    }
  }
  return faces;
}

function parseExplore(raw: unknown, field: string, source: string): OwnerExploreConfig {
  if (!isRecord(raw)) throw new Error(`${source}: ${field} must be an object`);
  const explore: OwnerExploreConfig = {};
  if (raw.command !== undefined) {
    explore.command = parseNonEmptyString(raw.command, `${field}.command`, source);
  }
  if (raw.url !== undefined) {
    const url = parseNonEmptyString(raw.url, `${field}.url`, source);
    if (!/^https?:\/\/\S+$/.test(url)) {
      throw new Error(`${source}: ${field}.url must be an http:// or https:// URL`);
    }
    explore.url = url;
  }
  if (raw.page !== undefined) {
    const page = parseNonEmptyString(raw.page, `${field}.page`, source);
    if (page.includes("\0") || page.split(/[\\/]/u).includes("..") || /^[a-zA-Z]:/u.test(page) || page.startsWith("/") || page.startsWith("\\")) {
      throw new Error(`${source}: ${field}.page must stay within the owner directory`);
    }
    explore.page = page;
  }
  if (raw.spec !== undefined) {
    explore.spec = normalizeRelativeDir(raw.spec, `${field}.spec`, source);
  }
  if (raw.readyPath !== undefined) {
    const readyPath = parseNonEmptyString(raw.readyPath, `${field}.readyPath`, source);
    if (!readyPath.startsWith("/") || /^\/[\\/]/u.test(readyPath) || readyPath.includes("\0")) {
      throw new Error(`${source}: ${field}.readyPath must start with "/"`);
    }
    explore.readyPath = readyPath;
  }
  return explore;
}

function parseStages(raw: unknown, field: string, source: string): OwnerStagesConfig {
  if (!isRecord(raw)) throw new Error(`${source}: ${field} must be an object`);
  const stages: OwnerStagesConfig = {};
  if (raw.types !== undefined) {
    if (typeof raw.types !== "string" || !TYPES_MODES.has(raw.types)) {
      throw new Error(`${source}: ${field}.types must be one of ${[...TYPES_MODES].join(", ")}`);
    }
    stages.types = raw.types as TypesStageMode;
  }
  if (raw.tests !== undefined) {
    if (typeof raw.tests !== "string" || !TESTS_MODES.has(raw.tests)) {
      throw new Error(`${source}: ${field}.tests must be one of ${[...TESTS_MODES].join(", ")}`);
    }
    stages.tests = raw.tests as TestsStageMode;
  }
  if (raw.explore !== undefined) {
    if (typeof raw.explore !== "string" || !EXPLORE_MODES.has(raw.explore)) {
      throw new Error(`${source}: ${field}.explore must be one of "auto" or "skip"`);
    }
    stages.explore = raw.explore as ExploreStageMode;
  }
  if (raw.verify !== undefined) {
    if (typeof raw.verify !== "string" || !VERIFY_MODES.has(raw.verify)) {
      throw new Error(`${source}: ${field}.verify must be one of ${[...VERIFY_MODES].join(", ")}`);
    }
    stages.verify = raw.verify as VerifyStageMode;
  }
  if (raw.format !== undefined) {
    if (typeof raw.format !== "string" || !FORMAT_MODES.has(raw.format)) {
      throw new Error(`${source}: ${field}.format must be one of "auto" or "skip"`);
    }
    stages.format = raw.format as FormatStageMode;
  }
  if (raw.audit !== undefined) {
    if (typeof raw.audit !== "string" || !AUDIT_MODES.has(raw.audit)) {
      throw new Error(`${source}: ${field}.audit must be one of "auto" or "skip"`);
    }
    stages.audit = raw.audit as AuditStageMode;
  }
  return stages;
}

function parseDrivers(raw: unknown, field: string, source: string): Record<string, OwnerDriverEntry> {
  if (!isRecord(raw)) throw new Error(`${source}: ${field} must be an object`);
  const drivers: Record<string, OwnerDriverEntry> = {};
  for (const [name, entry] of Object.entries(raw)) {
    const entryField = `${field}.${name}`;
    if (typeof entry === "string") {
      drivers[name] = parseNonEmptyString(entry, entryField, source);
      continue;
    }
    if (!isRecord(entry)) {
      throw new Error(`${source}: ${entryField} must be a command string or driver config object`);
    }
    const cfg: DriverConfig = {
      command: parseNonEmptyString(entry.command, `${entryField}.command`, source),
    };
    if (entry.timeoutMs !== undefined) {
      if (typeof entry.timeoutMs !== "number" || !Number.isFinite(entry.timeoutMs) || entry.timeoutMs <= 0 || entry.timeoutMs > MAX_DRIVER_TIMEOUT_MS) {
        throw new Error(`${source}: ${entryField}.timeoutMs must be between 1 and ${MAX_DRIVER_TIMEOUT_MS}`);
      }
      cfg.timeoutMs = entry.timeoutMs;
    }
    if (entry.cache !== undefined) {
      if (typeof entry.cache !== "boolean") throw new Error(`${source}: ${entryField}.cache must be true or false`);
      cfg.cache = entry.cache;
    }
    if (entry.keys !== undefined) {
      if (!Array.isArray(entry.keys) || !entry.keys.length || entry.keys.some((k) => typeof k !== "string" || !k.trim())) {
        throw new Error(`${source}: ${entryField}.keys must be a non-empty array of strings`);
      }
      cfg.keys = entry.keys.map((k) => k.trim());
    }
    if (entry.probeRaw !== undefined) {
      if (typeof entry.probeRaw !== "boolean") throw new Error(`${source}: ${entryField}.probeRaw must be true or false`);
      cfg.probeRaw = entry.probeRaw;
    }
    if (entry.cwd !== undefined) {
      cfg.cwd = normalizeDriverCwd(entry.cwd, `${entryField}.cwd`, source);
    }
    drivers[name] = cfg;
  }
  return drivers;
}

function assertNoOwnerOverlap(entries: readonly { area: string; dir: string; origin: string }[]): void {
  for (let i = 0; i < entries.length; i++) {
    for (let j = i + 1; j < entries.length; j++) {
      const a = entries[i];
      const b = entries[j];
      if (a.dir === b.dir) {
        throw new Error(`${b.origin} assigns ${b.dir || "."} to more than one spec area`);
      }
      if (a.dir && b.dir && (a.dir.startsWith(`${b.dir}/`) || b.dir.startsWith(`${a.dir}/`))) {
        throw new Error(`${b.origin}: overlapping owner directories "${a.dir}" and "${b.dir}"`);
      }
    }
  }
}

function parseOwnersRecord(
  value: unknown,
  field: string,
  source: string,
  specDir: string,
): Record<string, OwnerTargetConfig> {
  if (!isRecord(value)) {
    throw new Error(`${source}: ${field} must map spec areas to workspace directories`);
  }
  const owners: Record<string, OwnerTargetConfig> = {};
  const declared: { area: string; dir: string; origin: string }[] = [];
  for (const [area, entry] of Object.entries(value)) {
    if (!SPEC_AREA.test(area)) {
      throw new Error(`${source}: ${field}.${area} is not a valid spec area name`);
    }
    const entryField = `${field}.${area}`;
    let parsed: OwnerTargetConfig;
    if (typeof entry === "string") {
      parsed = { dir: validateOwnerDir(entry, entryField, source, specDir) };
    } else if (isRecord(entry)) {
      const dir = validateOwnerDir(entry.dir, `${entryField}.dir`, source, specDir);
      parsed = { dir };
      if (entry.lang !== undefined) parsed.lang = parseTargetLang(entry.lang, `${entryField}.lang`, source);
      if (entry.targets !== undefined) {
        if (!Array.isArray(entry.targets) || !entry.targets.length) {
          throw new Error(`${source}: ${entryField}.targets must be a non-empty array of target languages`);
        }
        parsed.targets = entry.targets.map((t, idx) => parseTargetLang(t, `${entryField}.targets[${idx}]`, source));
      }
      if (entry.runtime !== undefined) parsed.runtime = parseTsRuntime(entry.runtime, `${entryField}.runtime`, source);
      if (entry.faces !== undefined) parsed.faces = parseFaces(entry.faces, `${entryField}.faces`, source);
      if (entry.stages !== undefined) parsed.stages = parseStages(entry.stages, `${entryField}.stages`, source);
      if (entry.drivers !== undefined) parsed.drivers = parseDrivers(entry.drivers, `${entryField}.drivers`, source);
      if (entry.explore !== undefined) parsed.explore = parseExplore(entry.explore, `${entryField}.explore`, source);
      if (entry.verify !== undefined) {
        if (typeof entry.verify !== "string" || !VERIFY_MODES.has(entry.verify)) {
          throw new Error(`${source}: ${entryField}.verify must be one of ${[...VERIFY_MODES].join(", ")}`);
        }
        parsed.verify = entry.verify as VerifyStageMode;
      }
      if (entry.testCommand !== undefined) parsed.testCommand = parseNonEmptyString(entry.testCommand, `${entryField}.testCommand`, source);
      if (entry.verifyCommand !== undefined) parsed.verifyCommand = parseNonEmptyString(entry.verifyCommand, `${entryField}.verifyCommand`, source);
    } else {
      throw new Error(`${source}: ${entryField} must be a relative directory string or owner config object`);
    }
    declared.push({ area, dir: parsed.dir, origin: `${source}: ${field}` });
    owners[area] = parsed;
  }
  assertNoOwnerOverlap(declared);
  return owners;
}

function parseRawConfig(raw: unknown, source: string): VibestackConfig {
  if (!isRecord(raw)) throw new Error(`${source}: configuration must be a JSON object`);
  const parsed: VibestackConfig = {};
  if (raw.mode !== undefined) {
    if (typeof raw.mode !== "string" || !MODES.has(raw.mode)) {
      throw new Error(`${source}: mode must be one of "vibelang", "typescript", or "specs-only"`);
    }
    parsed.mode = raw.mode as VibestackMode;
  }
  if (raw.defaults !== undefined) {
    if (!isRecord(raw.defaults)) throw new Error(`${source}: defaults must be an object`);
    const defaults: VibestackDefaultsConfig = {};
    if (raw.defaults.lang !== undefined) defaults.lang = parseTargetLang(raw.defaults.lang, "defaults.lang", source);
    if (raw.defaults.runtime !== undefined) defaults.runtime = parseTsRuntime(raw.defaults.runtime, "defaults.runtime", source);
    if (raw.defaults.faces !== undefined) defaults.faces = parseFaces(raw.defaults.faces, "defaults.faces", source);
    if (raw.defaults.stages !== undefined) defaults.stages = parseStages(raw.defaults.stages, "defaults.stages", source);
    parsed.defaults = defaults;
  }
  if (raw.cacheDir !== undefined) {
    parsed.cacheDir = normalizeRelativeDir(raw.cacheDir, "cacheDir", source);
  }
  if (raw.spec !== undefined) {
    if (!isRecord(raw.spec)) throw new Error(`${source}: spec must be an object`);
    const spec: VibestackSpecConfig = {};
    if (raw.spec.dir !== undefined) spec.dir = normalizeRelativeDir(raw.spec.dir, "spec.dir", source);
    const specDir = spec.dir ?? "spec";
    if (raw.spec.exclude !== undefined) {
      if (!Array.isArray(raw.spec.exclude) || raw.spec.exclude.some((entry) => typeof entry !== "string")) {
        throw new Error(`${source}: spec.exclude must be an array of relative paths`);
      }
      spec.exclude = raw.spec.exclude.map((entry, index) => normalizeRelativeDir(entry, `spec.exclude[${index}]`, source));
    }
    if (raw.spec.owners !== undefined) {
      spec.owners = parseOwnersRecord(raw.spec.owners, "spec.owners", source, specDir);
    }
    parsed.spec = spec;
  }
  if (raw.signOff !== undefined) {
    if (typeof raw.signOff !== "boolean") throw new Error(`${source}: signOff must be true or false`);
    parsed.signOff = raw.signOff;
  }
  if (raw.stages !== undefined) {
    parsed.stages = parseStages(raw.stages, "stages", source);
  }
  if (raw.drivers !== undefined) {
    parsed.drivers = parseDrivers(raw.drivers, "drivers", source);
  }
  if (raw.explore !== undefined) {
    parsed.explore = parseExplore(raw.explore, "explore", source);
  }
  if (raw.studio !== undefined) {
    if (!isRecord(raw.studio)) throw new Error(`${source}: studio must be an object`);
    const studio: VibestackStudioConfig = {};
    for (const key of ["dev", "build", "check"] as const) {
      if (raw.studio[key] !== undefined) studio[key] = parseNonEmptyString(raw.studio[key], `studio.${key}`, source);
    }
    parsed.studio = studio;
  }
  if (raw.remote !== undefined) {
    if (!isRecord(raw.remote)) throw new Error(`${source}: remote must be an object`);
    parsed.remote = raw.remote;
  }
  return parsed;
}

function resolveDrivers(entries: Record<string, OwnerDriverEntry> | undefined): Record<string, ResolvedDriverConfig> {
  if (!entries) return {};
  const resolved: Record<string, ResolvedDriverConfig> = {};
  for (const [name, entry] of Object.entries(entries)) {
    if (typeof entry === "string") {
      resolved[name] = {
        command: entry,
        timeoutMs: DEFAULT_DRIVER_TIMEOUT_MS,
        cache: true,
        probeRaw: false,
        cwd: ".",
      };
    } else {
      resolved[name] = {
        command: entry.command,
        timeoutMs: entry.timeoutMs ?? DEFAULT_DRIVER_TIMEOUT_MS,
        cache: entry.cache ?? true,
        ...(entry.keys ? { keys: [...entry.keys] } : {}),
        probeRaw: entry.probeRaw ?? false,
        cwd: entry.cwd ?? ".",
      };
    }
  }
  return resolved;
}

function ownerPackage(dir: string): Record<string, unknown> {
  try {
    const pkg: unknown = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8"));
    return isRecord(pkg) ? pkg : {};
  } catch {
    return {};
  }
}

function declaresEffect(pkg: Record<string, unknown>): boolean {
  return [pkg.dependencies, pkg.devDependencies, pkg.optionalDependencies, pkg.peerDependencies]
    .some((deps) => isRecord(deps) && Object.hasOwn(deps, "effect"));
}

function pkgUsesVitest(dir: string): boolean {
  const pkg = ownerPackage(dir);
  if (isRecord(pkg.scripts) && typeof pkg.scripts.test === "string" && /\bvitest\b/.test(pkg.scripts.test)) return true;
  if (isRecord(pkg.dependencies) && "vitest" in pkg.dependencies) return true;
  return isRecord(pkg.devDependencies) && "vitest" in pkg.devDependencies;
}

function defaultTypesFor(lang: TargetLang): Exclude<TypesStageMode, "auto"> {
  switch (lang) {
    case "vibelang": return "vibelang";
    case "ts": return "tsc";
    case "rust": return "cargo";
    case "python": return "pyright";
    case "solidity": return "forge";
    case "solana": return "anchor";
    case "swift": return "swift";
    case "kotlin": return "gradle";
    case "specs-only": return "skip";
  }
}

function defaultTestsFor(lang: TargetLang, absDir: string): Exclude<TestsStageMode, "auto"> {
  switch (lang) {
    case "vibelang": return "vitest";
    case "ts": return pkgUsesVitest(absDir) ? "vitest" : "custom";
    case "rust":
    case "solana": return "cargo";
    case "python": return "pytest";
    case "solidity": return "forge";
    case "swift": return "swift";
    case "kotlin": return "gradle";
    case "specs-only": return "skip";
  }
}

function defaultExploreFor(lang: TargetLang, explore?: OwnerExploreConfig): ExploreStageMode {
  if (explore?.command || explore?.url) return "auto";
  return lang === "vibelang" || lang === "ts" ? "auto" : "skip";
}

function resolveOwnerConfig(
  resolvedRoot: string,
  area: string,
  dir: string,
  ownerCfg: Partial<OwnerTargetConfig> | undefined,
  defaultLang: TargetLang,
  defaultRuntime: OwnerRuntimeDefault,
  defaultFaces: OwnerFacesConfig | undefined,
  defaultStages: OwnerStagesConfig | undefined,
  allowDetect: boolean,
): ResolvedOwnerConfig {
  const absDir = dir ? path.join(resolvedRoot, dir) : resolvedRoot;
  const detected = allowDetect && defaultLang !== "specs-only" ? detectOwnerLang(absDir) : undefined;
  const lang: TargetLang = ownerCfg?.lang ?? detected ?? defaultLang;
  const targets = [...new Set<TargetLang>([lang, ...(ownerCfg?.targets ?? [])])];
  const configuredRuntime = ownerCfg?.runtime ?? defaultRuntime;
  const runtime = configuredRuntime !== "legacy-ts" ? configuredRuntime
    : lang === "ts" && ownerCfg?.lang === undefined
      && !(ownerCfg?.faces?.effect ?? defaultFaces?.effect) && !declaresEffect(ownerPackage(absDir))
    ? "plain"
    : "effect";

  const isTsLike = lang === "vibelang" || lang === "ts";
  const defaultEffect = lang === "vibelang" || (lang === "ts" && runtime === "effect");
  const defaultStore = lang === "ts" && runtime === "plain";
  const defaultReact: boolean | "auto" = isTsLike ? "auto" : false;

  const faces = {
    effect: ownerCfg?.faces?.effect ?? defaultFaces?.effect ?? defaultEffect,
    store: ownerCfg?.faces?.store ?? defaultFaces?.store ?? defaultStore,
    react: ownerCfg?.faces?.react ?? defaultFaces?.react ?? defaultReact,
    uniffi: ownerCfg?.faces?.uniffi ?? defaultFaces?.uniffi ?? false,
    hypothesis: ownerCfg?.faces?.hypothesis ?? defaultFaces?.hypothesis ?? (lang === "python"),
    proptest: ownerCfg?.faces?.proptest ?? defaultFaces?.proptest ?? (lang === "rust" || lang === "solana"),
  };

  const explore = ownerCfg?.explore;
  const rawTypes = ownerCfg?.stages?.types ?? defaultStages?.types ?? "auto";
  const rawTests = ownerCfg?.stages?.tests ?? defaultStages?.tests ?? "auto";
  const rawExplore = ownerCfg?.stages?.explore ?? defaultStages?.explore;
  const rawVerify = ownerCfg?.stages?.verify ?? ownerCfg?.verify ?? defaultStages?.verify ?? "none";
  const rawFormat = ownerCfg?.stages?.format ?? defaultStages?.format;
  const rawAudit = ownerCfg?.stages?.audit ?? defaultStages?.audit;

  const stages = {
    types: rawTypes === "auto" ? defaultTypesFor(lang) : rawTypes,
    tests: rawTests === "auto" ? defaultTestsFor(lang, absDir) : rawTests,
    explore: rawExplore ?? defaultExploreFor(lang, explore),
    verify: rawVerify,
    ...(rawFormat !== undefined ? { format: rawFormat } : {}),
    ...(rawAudit !== undefined ? { audit: rawAudit } : {}),
  };

  return {
    area,
    dir,
    lang,
    targets,
    runtime,
    faces,
    stages,
    drivers: resolveDrivers(ownerCfg?.drivers),
    ...(explore ? { explore: { ...explore } } : {}),
    ...(ownerCfg?.testCommand ? { testCommand: ownerCfg.testCommand } : {}),
    ...(ownerCfg?.verifyCommand ? { verifyCommand: ownerCfg.verifyCommand } : {}),
  };
}

const CONFIG_CACHE_LIMIT = 64;
const configCache = new Map<string, {
  stamp: string;
  explicitSignOff: boolean;
  ownerStamp: string;
  defaultRuntime: OwnerRuntimeDefault;
  defaultFaces?: OwnerFacesConfig;
  defaultStages?: OwnerStagesConfig;
  config: ResolvedVibestackConfig;
}>();

function statStamp(file: string): string {
  const s = fs.statSync(file, { bigint: true, throwIfNoEntry: false });
  return s ? `${s.dev}:${s.ino}:${s.size}:${s.mtimeNs}:${s.ctimeNs}` : "";
}

function ownerStampsFor(resolvedRoot: string, owners: Record<string, string>): string {
  const dirs = Object.values(owners);
  if (!dirs.length) return "";
  return dirs.sort().map((dir) => {
    const abs = path.join(resolvedRoot, dir);
    return `${dir}=${OWNER_MANIFEST_FILES.map((m) => statStamp(path.join(abs, m))).join(",")}`;
  }).join("|");
}

function readProjectConfig(root: string): { pkgRecord: Record<string, unknown>; rawConfig: VibestackConfig; configSource: string } {
  const configFile = path.join(root, "vibestack.json");
  const packageFile = path.join(root, "package.json");
  const pkg = fs.existsSync(packageFile) ? readJsonFile(packageFile) : undefined;
  const pkgRecord = isRecord(pkg) ? pkg : {};
  if (fs.existsSync(configFile)) return { pkgRecord, rawConfig: parseRawConfig(readJsonFile(configFile), "vibestack.json"), configSource: "vibestack.json" };
  const configSource = "package.json#vibestack";
  return { pkgRecord, rawConfig: pkgRecord.vibestack === undefined ? {} : parseRawConfig(pkgRecord.vibestack, configSource), configSource };
}

function loadConfigEntry(root: string): { config: ResolvedVibestackConfig; explicitSignOff: boolean } {
  const resolvedRoot = path.resolve(root);
  const configFile = path.join(resolvedRoot, "vibestack.json");
  const packageFile = path.join(resolvedRoot, "package.json");
  const stamp = `${statStamp(configFile)}|${statStamp(packageFile)}`;
  const cached = configCache.get(resolvedRoot);
  if (cached && cached.stamp === stamp && cached.ownerStamp === ownerStampsFor(resolvedRoot, cached.config.spec.owners)) {
    return cached;
  }

  const { pkgRecord, rawConfig, configSource } = readProjectConfig(resolvedRoot);
  const specDir = rawConfig.spec?.dir ?? "spec";
  const exclude = rawConfig.spec?.exclude ?? [];

  const pkgOwners = pkgRecord.specOwners !== undefined
    ? parseOwnersRecord(pkgRecord.specOwners, "specOwners", "package.json", specDir)
    : {};

  const configOwners: Record<string, OwnerTargetConfig> = {};
  if (rawConfig.spec?.owners) {
    for (const [area, entry] of Object.entries(rawConfig.spec.owners)) {
      configOwners[area] = typeof entry === "string" ? { dir: entry } : entry;
    }
  }

  const mergedOwners: Record<string, OwnerTargetConfig> = { ...pkgOwners, ...configOwners };
  const overlapChecks = Object.entries(mergedOwners).map(([area, entry]) => ({
    area,
    dir: entry.dir,
    origin: Object.hasOwn(configOwners, area) ? `${configSource}: spec.owners` : "package.json: specOwners",
  }));
  assertNoOwnerOverlap(overlapChecks);

  const explicitDefaultLang = rawConfig.defaults?.lang;
  const mode: VibestackMode = rawConfig.mode ?? (
    explicitDefaultLang === undefined || explicitDefaultLang === "vibelang"
      ? "vibelang"
      : explicitDefaultLang === "specs-only"
        ? "specs-only"
        : "typescript"
  );
  const defaultLang: TargetLang = explicitDefaultLang ?? (
    mode === "specs-only" ? "specs-only" : mode === "typescript" ? "ts" : "vibelang"
  );
  const legacyTypeScript = rawConfig.mode === "typescript" && explicitDefaultLang === undefined;
  const defaultRuntime: OwnerRuntimeDefault = rawConfig.defaults?.runtime
    ?? (legacyTypeScript && !declaresEffect(pkgRecord) ? "legacy-ts" : "effect");
  const defaultFaces = rawConfig.defaults?.faces;
  const defaultStages: OwnerStagesConfig = {
    ...(rawConfig.defaults?.stages ?? {}),
    ...(rawConfig.stages ?? {}),
  };

  const explicitRootEntry = Object.entries(mergedOwners).find(([, entry]) => entry.dir === "");
  const rootTarget: Partial<OwnerTargetConfig> = explicitRootEntry
    ? {
        ...explicitRootEntry[1],
        drivers: { ...(rawConfig.drivers ?? {}), ...(explicitRootEntry[1].drivers ?? {}) },
        explore: explicitRootEntry[1].explore ?? rawConfig.explore,
      }
    : {
        drivers: rawConfig.drivers,
        explore: rawConfig.explore,
      };
  const rootOwner = resolveOwnerConfig(
    resolvedRoot,
    explicitRootEntry ? explicitRootEntry[0] : "",
    "",
    rootTarget,
    defaultLang,
    defaultRuntime,
    defaultFaces,
    defaultStages,
    Boolean(explicitRootEntry),
  );

  const owners: Record<string, string> = {};
  const ownerConfigs: Record<string, ResolvedOwnerConfig> = {};
  for (const [area, entry] of Object.entries(mergedOwners)) {
    owners[area] = entry.dir;
    ownerConfigs[area] = entry.dir === ""
      ? rootOwner
      : resolveOwnerConfig(
          resolvedRoot,
          area,
          entry.dir,
          entry,
          defaultLang,
          defaultRuntime,
          defaultFaces,
          defaultStages,
          true,
        );
  }

  const cacheDir = rawConfig.cacheDir ?? ".spec-cache";
  const resolved: ResolvedVibestackConfig = {
    mode,
    defaults: { lang: defaultLang, runtime: defaultRuntime === "legacy-ts" ? "plain" : defaultRuntime },
    spec: { dir: specDir, exclude, owners, ownerConfigs },
    rootOwner,
    cacheDir,
    stages: {
      types: rootOwner.stages.types,
      tests: rootOwner.stages.tests,
      explore: rootOwner.stages.explore,
      verify: rootOwner.stages.verify,
      ...(rootOwner.stages.format !== undefined ? { format: rootOwner.stages.format } : {}),
      ...(rootOwner.stages.audit !== undefined ? { audit: rootOwner.stages.audit } : {}),
    },
    ...(rootOwner.explore ? { explore: rootOwner.explore } : {}),
    studio: { ...(rawConfig.studio ?? {}) },
    signOff: rawConfig.signOff ?? false,
  };
  if (!configCache.has(resolvedRoot) && configCache.size >= CONFIG_CACHE_LIMIT) {
    configCache.delete(configCache.keys().next().value!);
  }
  const entry = {
    stamp,
    explicitSignOff: rawConfig.signOff !== undefined,
    ownerStamp: ownerStampsFor(resolvedRoot, owners),
    defaultRuntime,
    defaultFaces,
    defaultStages,
    config: resolved,
  };
  configCache.set(resolvedRoot, entry);
  return entry;
}

/** Whether the project chose sign-off rather than taking the default. */
export const choosesSignOff = (root: string): boolean => loadConfigEntry(root).explicitSignOff;

export function loadConfig(root: string): ResolvedVibestackConfig {
  return loadConfigEntry(root).config;
}

export function ownerConfigFor(root: string, dirPrefix: string): ResolvedOwnerConfig {
  const resolvedRoot = path.resolve(root);
  const config = loadConfig(resolvedRoot);
  const rawNormalized = dirPrefix.replaceAll("\\", "/").replace(/^(?:\.\/)+/, "").replace(/\/+$/, "");
  const normalized = rawNormalized === "." ? "" : rawNormalized;
  if (!normalized) return config.rootOwner;
  for (const ownerCfg of Object.values(config.spec.ownerConfigs)) {
    if (ownerCfg.dir === normalized) return ownerCfg;
  }
  const cached = configCache.get(resolvedRoot);
  return resolveOwnerConfig(
    resolvedRoot,
    path.posix.basename(normalized),
    normalized,
    undefined,
    config.defaults.lang,
    cached?.defaultRuntime ?? config.defaults.runtime,
    cached?.defaultFaces,
    cached?.defaultStages,
    true,
  );
}

export function isExcludedSpecPath(relPosixPath: string, specConfig: Pick<ResolvedVibestackConfig["spec"], "dir" | "exclude">): boolean {
  if (!specConfig.exclude.length) return false;
  const normalized = relPosixPath.replaceAll("\\", "/").replace(/^\.\//, "").replace(/\/+$/, "");
  const prefix = `${specConfig.dir}/`;
  const withinSpec = normalized.startsWith(prefix) ? normalized.slice(prefix.length) : normalized;
  for (const excluded of specConfig.exclude) {
    if (normalized === excluded || normalized.startsWith(`${excluded}/`)) return true;
    if (withinSpec === excluded || withinSpec.startsWith(`${excluded}/`)) return true;
    const qualified = `${specConfig.dir}/${excluded}`;
    if (normalized === qualified || normalized.startsWith(`${qualified}/`)) return true;
  }
  return false;
}

export function cacheDirectory(root: string): string {
  return path.join(root, loadConfig(root).cacheDir);
}

export interface WorkspaceGlobs {
  readonly include: readonly string[];
  readonly exclude: readonly string[];
}

const yamlAnchorPattern = String.raw`&[^\s[\]{},#]+`;
const yamlTagPattern = String.raw`!(?:<[^>]*>|![^\s[\]{},!]*|[\w-]+![^\s[\]{},!]*|[^\s[\]{},!]+)?`;
const yamlPropertyPattern = `(?:${yamlAnchorPattern}\\s+${yamlTagPattern}|${yamlTagPattern}\\s+${yamlAnchorPattern}|${yamlAnchorPattern}|${yamlTagPattern})`;
const yamlPropertyBeforeValue = new RegExp(`(${yamlPropertyPattern})\\s+(?=\\S)`, "uy");
const yamlPropertyOnly = new RegExp(`(${yamlPropertyPattern})\\s*$`, "uy");
const yamlPropertyPrefix = new RegExp(`^${yamlPropertyPattern}\\s+`, "u");
const yamlPropertyBeforeFlow = new RegExp(`^${yamlPropertyPattern}\\s+(?=\\[)`, "u");
const yamlPropertyBeforeDelimiter = new RegExp(`(${yamlPropertyPattern})(?=\\s*[,\\]])`, "uy");
const yamlPropertyOnlyScalar =
  /^(?:&[^\s[\]{},#]+|!(?:<[^>]*>|![^\s[\]{},!/]*|[\w-]+![^\s[\]{},!/]*|[^\s[\]{},!/]+)?)$/u;

function isYamlPropertyOnly(raw: string): boolean {
  const scalar = raw.trim().replace(yamlPropertyPrefix, "");
  if (/^![^\s[\]{},!/]+$/u.test(scalar)) return false;
  return yamlPropertyOnlyScalar.test(scalar);
}

function scanYamlUnquoted(
  text: string,
  onChar: (ch: string, index: number, bracketDepth: number) => boolean | void,
  inFlow = false,
  initialQuote?: "'" | '"',
  initialScalarStart = true,
): { quote: "'" | '"' | undefined; scalarStart: boolean } {
  let quote: "'" | '"' | undefined = initialQuote;
  let scalarStart = initialScalarStart;
  let flowDepth = inFlow ? 1 : 0;
  const brackets: { close: "]" | "}"; literal: boolean; index: number }[] = inFlow
    ? [{ close: "]", literal: false, index: -1 }]
    : [];
  const seedDepth = brackets.length;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quote === '"') {
      if (ch === "\\") i++;
      else if (ch === '"') quote = undefined;
      continue;
    }
    if (quote === "'") {
      if (ch === "'" && text[i + 1] === "'") i++;
      else if (ch === "'") quote = undefined;
      continue;
    }
    if ((ch === "'" || ch === '"') && scalarStart) {
      quote = ch;
      scalarStart = false;
      continue;
    }
    if (onChar(ch, i, brackets.length) === true) return { quote, scalarStart };
    if (ch === "[" || ch === "{") {
      const innermost = brackets[brackets.length - 1];
      if (!(innermost?.literal && innermost.close === "]")) {
        brackets.push({ close: ch === "[" ? "]" : "}", literal: !scalarStart, index: i });
      }
      if (scalarStart) {
        flowDepth++;
        scalarStart = true;
      } else {
        scalarStart = false;
      }
    } else if (
      (ch === "]" || ch === "}") &&
      brackets.length > seedDepth &&
      !(
        ch === "]" &&
        brackets[brackets.length - 1]!.literal &&
        brackets[brackets.length - 1]!.close === "]" &&
        (i === brackets[brackets.length - 1]!.index + 1 ||
          (i === brackets[brackets.length - 1]!.index + 2 &&
            (text[brackets[brackets.length - 1]!.index + 1] === "!" ||
              text[brackets[brackets.length - 1]!.index + 1] === "^")))
      )
    ) {
      let match = -1;
      for (let j = brackets.length - 1; j >= seedDepth; j--) {
        if (!brackets[j]!.literal) break;
        if (brackets[j]!.close === ch) {
          match = j;
          break;
        }
      }
      if (match >= 0) {
        brackets.length = match;
        scalarStart = false;
      } else if (brackets[brackets.length - 1]!.close === ch) {
        if (!brackets.pop()!.literal) flowDepth--;
        scalarStart = false;
      }
    } else if (ch === "," && flowDepth > 0 && !brackets.some((bracket) => bracket.literal)) {
      scalarStart = true;
    } else if (
      ch === ":" &&
      !brackets.some((bracket) => bracket.literal) &&
      (text[i + 1] === undefined ||
        /\s/u.test(text[i + 1]!) ||
        (flowDepth > 0 && /[[{]/u.test(text[i + 1]!)))
    ) {
      scalarStart = true;
    } else if (scalarStart && (ch === "&" || ch === "!")) {
      yamlPropertyBeforeValue.lastIndex = i;
      const property = yamlPropertyBeforeValue.exec(text);
      if (property) {
        i += property[1]!.length - 1;
      } else {
        yamlPropertyBeforeDelimiter.lastIndex = i;
        const beforeDelimiter = yamlPropertyBeforeDelimiter.exec(text);
        if (beforeDelimiter) {
          i += beforeDelimiter[1]!.length - 1;
        } else {
          yamlPropertyOnly.lastIndex = i;
          const only = yamlPropertyOnly.exec(text);
          if (only) i += only[1]!.length - 1;
          else scalarStart = false;
        }
      }
    } else if (
      !/\s/u.test(ch) &&
      !(ch === "-" && scalarStart && flowDepth === 0 && (text[i + 1] === undefined || /\s/u.test(text[i + 1]!)))
    ) {
      scalarStart = false;
    }
  }
  return { quote, scalarStart };
}

function stripYamlComment(
  line: string,
  inFlow = false,
  initialQuote?: "'" | '"',
  initialScalarStart = true,
): { line: string; quote: "'" | '"' | undefined; scalarStart: boolean } {
  let cut = line.length;
  const { quote, scalarStart } = scanYamlUnquoted(
    line,
    (ch, i) => {
      if (ch === "#" && (i === 0 || /\s/.test(line[i - 1]!))) {
        cut = i;
        return true;
      }
    },
    inFlow,
    initialQuote,
    initialScalarStart,
  );
  return { line: line.slice(0, cut), quote, scalarStart };
}

function unquoteYamlScalar(raw: string): string {
  const trimmed = raw.trim().replace(yamlPropertyPrefix, "");
  if (isYamlPropertyOnly(raw)) return "";
  if (trimmed.length >= 2) {
    if (trimmed.startsWith("'") && trimmed.endsWith("'")) {
      return trimmed.slice(1, -1).replace(/''/g, "'");
    }
    if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
      return trimmed.slice(1, -1);
    }
  }
  return trimmed;
}

function findFlowClose(flowBuffer: string): number {
  const close = flowBuffer.trimStart().startsWith("{") ? "}" : "]";
  let found = -1;
  scanYamlUnquoted(flowBuffer, (ch, i, bracketDepth) => {
    if (i > 0 && ch === close && bracketDepth === 1) {
      found = i;
      return true;
    }
  });
  return found;
}

const yamlAliasOnly = /^\*([^\s[\]{},#]+)$/u;

function extractYamlAnchor(raw: string): { anchor: string | undefined; rest: string } {
  const trimmed = raw.trim();
  const prefix = yamlPropertyPrefix.exec(trimmed);
  const property = prefix ? prefix[0] : isYamlPropertyOnly(trimmed) ? trimmed : "";
  const anchor = /&([^\s[\]{},#]+)/u.exec(property)?.[1];
  return { anchor, rest: prefix ? trimmed.slice(prefix[0].length) : property ? "" : trimmed };
}

function resolveYamlAlias(
  raw: string,
  anchors: ReadonlyMap<string, readonly string[]>,
): string[] | undefined {
  const alias = yamlAliasOnly.exec(raw.trim())?.[1];
  if (alias === undefined) return undefined;
  const anchored = anchors.get(alias);
  return anchored ? [...anchored] : undefined;
}

function splitYamlFlowItems(
  flowBody: string,
  anchors: Map<string, readonly string[]> = new Map(),
): string[] {
  const items: string[] = [];
  let start = 0;
  const pushPiece = (rawPiece: string): void => {
    const resolved = resolveYamlAlias(rawPiece, anchors);
    if (resolved) {
      items.push(...resolved);
      return;
    }
    const piece = unquoteYamlScalar(rawPiece);
    if (!piece) return;
    const { anchor } = extractYamlAnchor(rawPiece);
    if (anchor) anchors.set(anchor, [piece]);
    items.push(piece);
  };
  scanYamlUnquoted(
    flowBody,
    (ch, i, bracketDepth) => {
      if (ch === "," && bracketDepth === 1) {
        pushPiece(flowBody.slice(start, i));
        start = i + 1;
      }
    },
    true,
  );
  pushPiece(flowBody.slice(start));
  return items;
}

/**
 * Register anchors defined inside a preceding key's flow value
 * (`defs: [&one apps/*, libs/*]` or `defs: {one: &one apps/*}`) so a
 * later alias in `packages:` resolves instead of leaking the literal
 * `*one`. The items themselves are not package patterns, so they are
 * discarded; only their anchors are kept.
 */
function registerYamlFlowAnchors(
  flowBody: string,
  anchors: Map<string, readonly string[]>,
): void {
  const pieces: string[] = [];
  let start = 0;
  scanYamlUnquoted(
    flowBody,
    (ch, i, bracketDepth) => {
      if (ch === "," && bracketDepth === 1) {
        pieces.push(flowBody.slice(start, i));
        start = i + 1;
      }
    },
    true,
  );
  pieces.push(flowBody.slice(start));
  for (const rawPiece of pieces) {
    let piece = rawPiece.trim();
    if (!piece) continue;
    // A flow-mapping entry anchors its value, not its key
    // (`one: &one apps/*`); a plain scalar with a colon but no space
    // after it (`apps/*:foo`) is not a mapping entry. A quoted key
    // ends unambiguously, so its value may follow the colon directly
    // (`"one":&one apps/*`).
    const mapping =
      /^(?:"(?:[^"\\]|\\.)*"|'[^']*')\s*:\s*(.*)$|^[^:\s][^:]*?\s*:(?:\s+(.*)|\s*)$/su.exec(
        piece,
      );
    if (mapping && !piece.startsWith("&") && !piece.startsWith("!")) {
      piece = (mapping[1] ?? mapping[2] ?? "").trim();
      if (!piece) continue;
    }
    const { anchor, rest } = extractYamlAnchor(piece);
    const value = anchor ? rest : piece;
    if (value.startsWith("[") || value.startsWith("{")) {
      const endIdx = findFlowClose(value);
      if (endIdx < 0) continue;
      if (anchor && value.startsWith("[")) {
        anchors.set(anchor, splitYamlFlowItems(value.slice(1, endIdx), anchors));
      } else {
        registerYamlFlowAnchors(value.slice(1, endIdx), anchors);
      }
      continue;
    }
    if (!anchor || !rest) continue;
    const resolved = resolveYamlAlias(rest, anchors);
    anchors.set(anchor, resolved ?? [unquoteYamlScalar(rest)].filter(Boolean));
  }
}

type PendingYamlAnchor = { name: string; indent: number; items: string[] };
type PendingYamlFlowAnchor = {
  name: string;
  buffer: string;
  quote: "'" | '"' | undefined;
  scalarStart: boolean;
};

function collectPrePackagesAnchors(
  line: string,
  anchors: Map<string, readonly string[]>,
  stripped: ReturnType<typeof stripYamlComment>,
): { pendingAnchor?: PendingYamlAnchor; pendingFlowAnchor?: PendingYamlFlowAnchor } {
  let pendingAnchor: PendingYamlAnchor | undefined;
  let pendingFlowAnchor: PendingYamlFlowAnchor | undefined;
  // An anchor can also be defined on a sequence item of some other
  // top-level list before `packages:` (`shared: [- &one libs/one]`
  // written as a block sequence): register it so a later alias in
  // `packages:` resolves instead of leaking the literal `*one`.
  const seqItem = /^(\s*)-(?:\s+(.*)|\s*)$/u.exec(line);
  if (seqItem) {
    const { anchor, rest } = extractYamlAnchor((seqItem[2] ?? "").trim());
    if (anchor) {
      if (!rest) {
        // Anchored block sequence: its items follow, indented past
        // this item (pendingAnchor collects them like a key's).
        pendingAnchor = { name: anchor, indent: seqItem[1]!.length + 1, items: [] };
      } else if (rest.startsWith("[")) {
        const endIdx = findFlowClose(rest);
        if (endIdx >= 0) {
          anchors.set(anchor, splitYamlFlowItems(rest.slice(1, endIdx), anchors));
        } else {
          pendingFlowAnchor = {
            name: anchor,
            buffer: rest,
            quote: stripped.quote,
            scalarStart: stripped.scalarStart,
          };
        }
      } else if (!/^[^'"][^:]*:(?:\s|$)/u.test(rest)) {
        // Anchored scalar (an anchored mapping item is not a package
        // list, so `key: value` items are left unregistered).
        const resolved = resolveYamlAlias(rest, anchors);
        anchors.set(anchor, resolved ?? [unquoteYamlScalar(rest)].filter(Boolean));
      }
    }
    if (!anchor && (rest.startsWith("[") || rest.startsWith("{"))) {
      // Anchors inside an unanchored flow item of another list
      // (`- [&one libs/one]`) still resolve in `packages:`.
      const endIdx = findFlowClose(rest);
      if (endIdx >= 0) {
        registerYamlFlowAnchors(rest.slice(1, endIdx), anchors);
      } else {
        pendingFlowAnchor = {
          name: "",
          buffer: rest,
          quote: stripped.quote,
          scalarStart: stripped.scalarStart,
        };
      }
    }
    // Fall through: an anchored mapping value on the item
    // (`- foo: &a libs/one`) is still registered by keyLine below.
  }
  const keyLine = new RegExp(
    `^(\\s*)(?:${yamlPropertyPattern}\\s+)?(?:"[^"]+"|'[^']+'|[^:\\s][^:]*?)\\s*:(.*)$`,
    "u",
  ).exec(line);
  if (keyLine) {
    const { anchor, rest } = extractYamlAnchor(keyLine[2]!.trim());
    if (anchor) {
      if (!rest) {
        pendingAnchor = { name: anchor, indent: keyLine[1]!.length, items: [] };
      } else if (rest.startsWith("[")) {
        const endIdx = findFlowClose(rest);
        if (endIdx >= 0) {
          anchors.set(anchor, splitYamlFlowItems(rest.slice(1, endIdx), anchors));
        } else {
          pendingFlowAnchor = {
            name: anchor,
            buffer: rest,
            quote: stripped.quote,
            scalarStart: stripped.scalarStart,
          };
        }
      } else {
        const resolved = resolveYamlAlias(rest, anchors);
        anchors.set(anchor, resolved ?? [unquoteYamlScalar(rest)].filter(Boolean));
      }
    } else if (rest.startsWith("[") || rest.startsWith("{")) {
      // Anchors inside an unanchored flow value of a preceding key
      // (`defs: [&one apps/*]` / `defs: {one: &one apps/*}`) still
      // resolve in `packages:`; the value itself is not a pattern.
      const endIdx = findFlowClose(rest);
      if (endIdx >= 0) {
        registerYamlFlowAnchors(rest.slice(1, endIdx), anchors);
      } else {
        pendingFlowAnchor = {
          name: "",
          buffer: rest,
          quote: stripped.quote,
          scalarStart: stripped.scalarStart,
        };
      }
    }
  }
  return { pendingAnchor, pendingFlowAnchor };
}

export function parsePnpmWorkspacePackages(yamlText: string): string[] | undefined {
  const lines = yamlText.replace(/^\uFEFF/, "").split(/\r?\n/);
  const patterns: string[] = [];
  let inPackages = false;
  let inFlow = false;
  let flowBuffer = "";
  let flowQuote: "'" | '"' | undefined;
  let flowScalarStart = true;
  let blockItem: string | undefined;
  let blockIndent = 0;
  let blockQuote: "'" | '"' | undefined;
  let blockScalarStart = true;
  let rootIndent: number | undefined;
  const anchors = new Map<string, readonly string[]>();
  let pendingAnchor: { name: string; indent: number; items: string[] } | undefined;
  let pendingAnchorItem: string | undefined;
  let pendingAnchorItemIndent = 0;
  let pendingAnchorQuote: "'" | '"' | undefined;
  let pendingAnchorScalarStart = true;
  let pendingFlowAnchor:
    | { name: string; buffer: string; quote: "'" | '"' | undefined; scalarStart: boolean }
    | undefined;
  const flushBlockItem = (): void => {
    if (blockItem === undefined) return;
    const raw = blockItem;
    blockItem = undefined;
    if (isYamlPropertyOnly(raw)) return;
    const resolved = resolveYamlAlias(raw, anchors);
    if (resolved) {
      patterns.push(...resolved);
      return;
    }
    const scalar = unquoteYamlScalar(raw);
    if (scalar) {
      const { anchor } = extractYamlAnchor(raw);
      if (anchor) anchors.set(anchor, [scalar]);
      patterns.push(scalar);
    }
  };

  const flushPendingAnchorItem = (): void => {
    if (!pendingAnchor || pendingAnchorItem === undefined) return;
    const rawItem = pendingAnchorItem;
    pendingAnchorItem = undefined;
    const resolved = resolveYamlAlias(rawItem, anchors);
    if (resolved) pendingAnchor.items.push(...resolved);
    else if (!isYamlPropertyOnly(rawItem)) {
      const scalar = unquoteYamlScalar(rawItem);
      if (scalar) {
        const { anchor } = extractYamlAnchor(rawItem);
        if (anchor) anchors.set(anchor, [scalar]);
        pendingAnchor.items.push(scalar);
      }
    }
  };

  for (const rawLine of lines) {
    const rawIndent = /^\s*/u.exec(rawLine)![0].length;
    const isContinuation =
      !inFlow && inPackages && blockItem !== undefined && rawLine.trim() !== "" && rawIndent > blockIndent;
    const isAnchorContinuation =
      !inPackages &&
      pendingAnchor !== undefined &&
      pendingAnchorItem !== undefined &&
      rawLine.trim() !== "" &&
      rawIndent > pendingAnchorItemIndent;
    const stripped: ReturnType<typeof stripYamlComment> = isContinuation
      ? stripYamlComment(rawLine, false, blockQuote, blockScalarStart)
      : isAnchorContinuation
        ? stripYamlComment(rawLine, false, pendingAnchorQuote, pendingAnchorScalarStart)
        : pendingFlowAnchor && !inPackages
          ? stripYamlComment(rawLine, true, pendingFlowAnchor.quote, pendingFlowAnchor.scalarStart)
          : stripYamlComment(rawLine, inFlow, flowQuote, flowScalarStart);
    const line = stripped.line;
    const prevFlowQuote = flowQuote;
    const prevBlockQuote = blockQuote;
    const prevPendingFlowQuote = pendingFlowAnchor?.quote;
    const prevPendingAnchorQuote = pendingAnchorQuote;
    if (pendingFlowAnchor && !inPackages) {
      pendingFlowAnchor.quote = stripped.quote;
      pendingFlowAnchor.scalarStart = stripped.scalarStart;
    }
    if (inFlow) {
      flowQuote = stripped.quote;
      flowScalarStart = stripped.scalarStart;
    } else if (isContinuation) {
      blockQuote = stripped.quote;
      blockScalarStart = stripped.scalarStart;
    } else if (isAnchorContinuation) {
      pendingAnchorQuote = stripped.quote;
      pendingAnchorScalarStart = stripped.scalarStart;
    }
    if (!inPackages) {
      const content = line.trim();
      if (!content || content === "---" || content === "..." || content.startsWith("%")) continue;
      if (rootIndent === undefined) rootIndent = rawIndent;
      if (pendingFlowAnchor) {
        pendingFlowAnchor.buffer =
          prevPendingFlowQuote === '"' && /(?:^|[^\\])(?:\\\\)*\\$/u.test(pendingFlowAnchor.buffer.trimEnd())
            ? `${pendingFlowAnchor.buffer.trimEnd().slice(0, -1)}${content}`
            : `${pendingFlowAnchor.buffer} ${content}`;
        const endIdx = findFlowClose(pendingFlowAnchor.buffer);
        if (endIdx >= 0) {
          if (pendingFlowAnchor.name) {
            anchors.set(
              pendingFlowAnchor.name,
              splitYamlFlowItems(pendingFlowAnchor.buffer.slice(1, endIdx), anchors),
            );
          } else {
            registerYamlFlowAnchors(pendingFlowAnchor.buffer.slice(1, endIdx), anchors);
          }
          pendingFlowAnchor = undefined;
        }
        continue;
      }
      if (pendingAnchor) {
        if (isAnchorContinuation) {
          const piece = line.trim();
          pendingAnchorItem = !pendingAnchorItem
            ? piece
            : prevPendingAnchorQuote === '"' && /(?:^|[^\\])(?:\\\\)*\\$/u.test(pendingAnchorItem)
              ? `${pendingAnchorItem.slice(0, -1)}${piece}`
              : `${pendingAnchorItem} ${piece}`;
          continue;
        }
        const item = /^(\s*)-(?:\s+(.*)|\s*)$/u.exec(line);
        if (item && item[1]!.length >= pendingAnchor.indent) {
          flushPendingAnchorItem();
          pendingAnchorItemIndent = item[1]!.length;
          pendingAnchorItem = (item[2] ?? "").trim();
          pendingAnchorQuote = stripped.quote;
          pendingAnchorScalarStart = stripped.scalarStart;
          continue;
        }
        flushPendingAnchorItem();
        anchors.set(pendingAnchor.name, pendingAnchor.items);
        pendingAnchor = undefined;
      }
      const header = new RegExp(
        `^(\\s*)(?:${yamlPropertyPattern}\\s+)?(?:"packages"|'packages'|packages)\\s*:(.*)$`,
        "u",
      ).exec(line);
      if (header && header[1]!.length === rootIndent) {
        inPackages = true;
        const rest = header[2]!.trim().replace(yamlPropertyBeforeFlow, "");
        const aliased = resolveYamlAlias(rest.replace(yamlPropertyPrefix, ""), anchors);
        if (aliased) return aliased;
        if (rest.startsWith("[")) {
          inFlow = true;
          flowQuote = stripped.quote;
          flowScalarStart = stripped.scalarStart;
          flowBuffer = rest;
          const endIdx = findFlowClose(flowBuffer);
          if (endIdx >= 0) return splitYamlFlowItems(flowBuffer.slice(1, endIdx), anchors);
        }
        continue;
      }
      const collected = collectPrePackagesAnchors(line, anchors, stripped);
      if (collected.pendingAnchor) pendingAnchor = collected.pendingAnchor;
      if (collected.pendingFlowAnchor) pendingFlowAnchor = collected.pendingFlowAnchor;
      continue;
    }

    if (inFlow) {
      flowBuffer = prevFlowQuote === '"' && /(?:^|[^\\])(?:\\\\)*\\$/u.test(flowBuffer.trimEnd())
        ? `${flowBuffer.trimEnd().slice(0, -1)}${line.trim()}`
        : `${flowBuffer} ${line.trim()}`;
      const endIdx = findFlowClose(flowBuffer);
      if (endIdx >= 0) return splitYamlFlowItems(flowBuffer.slice(1, endIdx), anchors);
      continue;
    }

    if (!line.trim()) continue;
    if (isContinuation) {
      const piece = line.trim();
      blockItem = !blockItem
        ? piece
        : prevBlockQuote === '"' && /(?:^|[^\\])(?:\\\\)*\\$/u.test(blockItem)
          ? `${blockItem.slice(0, -1)}${piece}`
          : `${blockItem} ${piece}`;
      continue;
    }
    const lineIndent = /^\s*/u.exec(line)![0].length;
    if (lineIndent < (rootIndent ?? 0) || (lineIndent === (rootIndent ?? 0) && !/^-(?:\s|$)/.test(line.trim()))) {
      flushBlockItem();
      break;
    }
    const trimmed = line.trim();
    if (trimmed.startsWith("[")) {
      inFlow = true;
      flowQuote = stripped.quote;
      flowScalarStart = stripped.scalarStart;
      flowBuffer = trimmed;
      const endIdx = findFlowClose(flowBuffer);
      if (endIdx >= 0) return splitYamlFlowItems(flowBuffer.slice(1, endIdx), anchors);
      continue;
    }
    const itemMatch = /^(\s*)-(?:\s+(.*)|\s*)$/u.exec(line);
    if (itemMatch) {
      flushBlockItem();
      blockIndent = itemMatch[1]!.length;
      blockItem = (itemMatch[2] ?? "").trim();
      blockQuote = stripped.quote;
      blockScalarStart = stripped.scalarStart;
    }
  }

  flushBlockItem();
  return inPackages ? patterns : undefined;
}

export function normalizeWorkspacePatterns(rawPatterns: readonly string[]): WorkspaceGlobs {
  const include: string[] = [];
  const exclude: string[] = [];
  const seenInclude = new Set<string>();
  const seenExclude = new Set<string>();

  for (const raw of rawPatterns) {
    let body = raw.trim().replace(/\\/g, "/");
    const negated = body.startsWith("!") && body[1] !== "(";
    if (negated) body = body.slice(1).trim();
    while (body.startsWith("./")) body = body.slice(2);
    body = body.replace(/\/+$/, "");
    if (!body || body === ".") continue;
    if (negated) {
      if (!seenExclude.has(body)) {
        seenExclude.add(body);
        exclude.push(body);
      }
    } else if (!seenInclude.has(body)) {
      seenInclude.add(body);
      include.push(body);
    }
  }
  return { include, exclude };
}

export function workspaceGlobs(root: string): WorkspaceGlobs {
  const yamlPath = path.join(root, "pnpm-workspace.yaml");
  if (fs.existsSync(yamlPath)) {
    const parsed = parsePnpmWorkspacePackages(fs.readFileSync(yamlPath, "utf8"));
    if (parsed !== undefined) return normalizeWorkspacePatterns(parsed);
  }
  const rootPkgPath = path.join(root, "package.json");
  if (fs.existsSync(rootPkgPath)) {
    try {
      const rootPkg = JSON.parse(fs.readFileSync(rootPkgPath, "utf8")) as { workspaces?: unknown };
      const raw = Array.isArray(rootPkg.workspaces)
        ? rootPkg.workspaces
        : rootPkg.workspaces && typeof rootPkg.workspaces === "object" && Array.isArray((rootPkg.workspaces as { packages?: unknown }).packages)
          ? (rootPkg.workspaces as { packages: unknown[] }).packages
          : [];
      return normalizeWorkspacePatterns(raw.filter((item): item is string => typeof item === "string"));
    } catch {
      return { include: [], exclude: [] };
    }
  }
  return { include: [], exclude: [] };
}

const WORKSPACE_SCAN_EXCLUDES = [
  "**/node_modules/**",
  "**/.git/**",
  "**/dist/**",
  "**/gen/**",
  "**/.spec-cache/**",
  "**/.cache/**",
  "**/.turbo/**",
  "**/.worktrees/**",
];

function splitGlobAlternatives(inner: string, separator: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let inClass = false;
  let start = 0;
  for (let i = 0; i < inner.length; i += 1) {
    const ch = inner[i]!;
    if (inClass) {
      if (ch === "]") inClass = false;
    } else if (ch === "[") inClass = true;
    else if (ch === "{" || ch === "(") depth += 1;
    else if (ch === "}" || ch === ")") depth -= 1;
    else if (ch === separator && depth === 0) {
      parts.push(inner.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(inner.slice(start));
  return parts;
}

export function patternSegmentDeclaresName(part: string, name: string): boolean {
  if (part === name) return true;
  if (part.startsWith("{") && part.endsWith("}")) {
    return splitGlobAlternatives(part.slice(1, -1), ",").some((alt) =>
      patternSegmentDeclaresName(alt.trim(), name),
    );
  }
  const extglob = /^[@+?*]\((.*)\)$/.exec(part);
  if (extglob) {
    return splitGlobAlternatives(extglob[1]!, "|").some((alt) =>
      patternSegmentDeclaresName(alt.trim(), name),
    );
  }
  if (/[*?]/.test(part.replace(/\[[^\]]*\]/g, ""))) return false;
  try {
    return path.matchesGlob(name, part);
  } catch {
    return false;
  }
}

function workspaceSegmentsMatch(
  patternParts: readonly string[],
  segments: readonly string[],
  patternIndex = 0,
  segmentIndex = 0,
  memo: Map<string, boolean> = new Map(),
): boolean {
  const key = `${patternIndex}:${segmentIndex}`;
  const cached = memo.get(key);
  if (cached !== undefined) return cached;
  let result: boolean;
  if (patternIndex >= patternParts.length) {
    result = segmentIndex >= segments.length;
  } else if (patternParts[patternIndex] === "**") {
    result = false;
    for (let i = segmentIndex; i <= segments.length; i += 1) {
      if (workspaceSegmentsMatch(patternParts, segments, patternIndex + 1, i, memo)) {
        result = true;
        break;
      }
    }
  } else if (segmentIndex >= segments.length) {
    result = false;
  } else {
    let ok: boolean;
    try {
      ok = path.matchesGlob(segments[segmentIndex]!, patternParts[patternIndex]!);
    } catch {
      ok = patternParts[patternIndex] === segments[segmentIndex];
    }
    result =
      ok && workspaceSegmentsMatch(patternParts, segments, patternIndex + 1, segmentIndex + 1, memo);
  }
  memo.set(key, result);
  return result;
}

function testFixturesPairIsDeclared(
  patternParts: readonly string[],
  segments: readonly string[],
  index: number,
): boolean {
  return patternParts.some(
    (part, p) =>
      patternSegmentDeclaresName(part, "test") &&
      patternParts[p + 1] !== undefined &&
      patternSegmentDeclaresName(patternParts[p + 1]!, "fixtures") &&
      workspaceSegmentsMatch(patternParts.slice(0, p), segments.slice(0, index)) &&
      workspaceSegmentsMatch(patternParts.slice(p + 2), segments.slice(index + 2)),
  );
}

export function workspaceMemberDirs(root: string): string[] {
  const globs = workspaceGlobs(root);
  if (globs.include.length === 0) {
    return ["apps", "packages"].flatMap((container) => {
      const containerDir = path.join(root, container);
      if (!fs.existsSync(containerDir)) return [];
      return fs.readdirSync(containerDir, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && fs.existsSync(path.join(containerDir, entry.name, "package.json")))
        .map((entry) => `${container}/${entry.name}`)
        .sort((a, b) => a.localeCompare(b));
    });
  }
  const manifestPatterns = globs.include.map((pat) => `${pat}/package.json`);
  const excludePatterns = [
    ...WORKSPACE_SCAN_EXCLUDES,
    "package.json",
    ...globs.exclude.flatMap((pat) => [`${pat}/package.json`, `${pat}/**/package.json`]),
  ];
  const found = fs.globSync(manifestPatterns, { cwd: root, exclude: excludePatterns })
    .map((rel) => rel.split(path.sep).join("/"))
    .filter((rel) => rel.endsWith("/package.json"))
    .map((rel) => rel.slice(0, -"/package.json".length))
    .filter((dirRel) => !globs.exclude.some((pat) => path.matchesGlob(dirRel, pat)))
    .filter((dirRel) => {
      const segments = dirRel.split("/");
      // Every test/fixtures pair must be declared positionally by the
      // same include pattern, mirroring expandWorkspacePattern in
      // emulate/registry.ts (which judges each pattern on its own): a
      // member under a second, undeclared pair
      // (test/fixtures/x/test/fixtures/pkg via test/fixtures/**/pkg) is
      // dropped by both readers, and declarations may not be mixed
      // across patterns (test/fixtures/**/pkg plus
      // */fixtures/x/test/fixtures/pkg still drops it).
      const pairIndexes = segments.flatMap((seg, i) =>
        seg === "test" && segments[i + 1] === "fixtures" ? [i] : [],
      );
      return globs.include.some((pat) => {
        const patternParts = pat.split("/");
        return pairIndexes.every((i) =>
          testFixturesPairIsDeclared(patternParts, segments, i),
        );
      });
    });
  return [...new Set(found)].sort((a, b) => a.localeCompare(b));
}

function parseTomlSectionStringArray(text: string, sectionRe: RegExp, key: string): string[] {
  const lines = text.split(/\r?\n/);
  let inSection = false;
  let collecting = false;
  let buf = "";
  const keyRe = new RegExp(`^\\s*${key}\\s*=\\s*(.*)$`);
  for (const rawLine of lines) {
    const line = rawLine.replace(/#.*$/, "");
    const trimmed = line.trim();
    if (!collecting && /^\[[^\]]+\]$/.test(trimmed)) {
      inSection = sectionRe.test(trimmed);
      continue;
    }
    if (!inSection) continue;
    if (!collecting) {
      const m = keyRe.exec(line);
      if (!m) continue;
      buf = m[1];
      collecting = true;
    } else {
      buf += ` ${line}`;
    }
    if (collecting && buf.includes("]")) {
      const closeIdx = buf.indexOf("]");
      const slice = buf.slice(0, closeIdx + 1);
      const out: string[] = [];
      for (const match of slice.matchAll(/["']([^"']+)["']/g)) {
        if (match[1]) out.push(match[1]);
      }
      return out;
    }
  }
  return [];
}

function expandWorkspacePattern(root: string, pattern: string): string[] {
  const norm = pattern.trim().replaceAll("\\", "/").replace(/^(?:\.\/)+/, "").replace(/\/+$/, "");
  if (!norm || norm.startsWith("/") || norm.includes("..")) return [];
  const parts = norm.split("/").filter(Boolean);
  let frontier = [""];
  for (const part of parts) {
    const next: string[] = [];
    const hasWild = part.includes("*");
    const re = hasWild ? new RegExp(`^${part.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replaceAll("*", "[^/]*")}$`) : undefined;
    for (const rel of frontier) {
      const base = rel ? path.join(root, rel) : root;
      if (!hasWild) {
        const candidate = rel ? `${rel}/${part}` : part;
        if (fs.statSync(path.join(root, candidate), { throwIfNoEntry: false })?.isDirectory()) next.push(candidate);
      } else {
        let entries: fs.Dirent[];
        try { entries = fs.readdirSync(base, { withFileTypes: true }); } catch { continue; }
        for (const entry of entries) {
          if (!entry.isDirectory() || entry.name.startsWith(".") || !re!.test(entry.name)) continue;
          next.push(rel ? `${rel}/${entry.name}` : entry.name);
        }
      }
    }
    frontier = next;
    if (!frontier.length) break;
  }
  return frontier;
}

export function cargoWorkspaceMemberDirs(dir: string): Set<string> {
  const manifestPath = path.join(dir, "Cargo.toml");
  if (!fs.existsSync(manifestPath)) return new Set();
  let text: string;
  try { text = fs.readFileSync(manifestPath, "utf8"); } catch { return new Set(); }
  const memberPatterns = parseTomlSectionStringArray(text, /^\[workspace\]$/i, "members");
  if (!memberPatterns.length) return new Set();
  const excludePatterns = parseTomlSectionStringArray(text, /^\[workspace\]$/i, "exclude");
  const excluded = new Set<string>(["gen"]);
  for (const pat of excludePatterns) {
    for (const hit of expandWorkspacePattern(dir, pat)) excluded.add(hit);
  }
  const members = new Set<string>();
  for (const pat of memberPatterns) {
    for (const hit of expandWorkspacePattern(dir, pat)) {
      if (!excluded.has(hit)) members.add(hit);
    }
  }
  return members;
}
