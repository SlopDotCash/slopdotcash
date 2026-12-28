import { createHash } from "node:crypto";
import fs from "node:fs";
import type { ServerResponse } from "node:http";
import path from "node:path";
import { loadConfig } from "../config.ts";
import { parseTomlStringArray } from "../util.ts";
import {
  CORS_HEADERS,
  createEmulatorServer,
  type EmulatorOptions,
  type ParsedRequest,
  type RunningEmulator,
  saveJsonAtomic,
} from "./server.ts";

// ---------------------------------------------------------------------------
// 1. Emulator verification manifest schema & contract hashing
// ---------------------------------------------------------------------------

/** Default manifest location relative to project root. */
export const DEFAULT_MANIFEST_PATH = "emulators/manifest.json";

export type EmulatorKind = "http" | "ws" | "grpc" | "llm" | "voice" | "image" | "maps" | "custom";
export type EmulatorProvider = "emulate-builtin" | "vibestack-custom" | "local-model" | "canned-fixture";
export type EmulatorVerificationStatus = "verified" | "unverified" | "stale";

/** Single emulated external service entry recorded in `emulators/manifest.json`. */
export interface EmulatorEntry {
  readonly service: string;
  readonly kind: EmulatorKind;
  readonly provider: EmulatorProvider;
  readonly baseUrlEnv: string;
  readonly docsUrl?: string;
  readonly files: readonly string[];
  readonly status: EmulatorVerificationStatus;
  readonly contractHash: string;
  readonly verifiedAt?: string;
  readonly verifiedEndpoints?: readonly string[];
  readonly capturesDir?: string;
  readonly notes?: string;
  readonly startCommand?: string;
  readonly port?: number;
  readonly healthPath?: string;
}

/** Root manifest schema persisted at `emulators/manifest.json`. */
export interface EmulatorManifest {
  readonly version: 1;
  readonly entries: readonly EmulatorEntry[];
  /** Optional hostnames (exact or `*.domain`) excluded from `emulate audit` (e.g. static user-facing links). */
  readonly ignoreHosts?: readonly string[];
  /** Optional relative directories excluded from `emulate audit` (e.g. emulator harness directories). */
  readonly ignoreDirs?: readonly string[];
}

/** Entry decorated with live hash resolution and staleness diagnostics. */
export interface ResolvedEmulatorEntry extends EmulatorEntry {
  readonly currentContractHash: string;
  readonly effectiveStatus: EmulatorVerificationStatus;
  readonly missingFiles: readonly string[];
  readonly reason?: string;
}

/** Summary of resolved verification statuses across all manifest entries. */
export interface ResolvedManifestStatus {
  readonly manifestPath: string;
  readonly exists: boolean;
  readonly entries: readonly ResolvedEmulatorEntry[];
  readonly summary: {
    readonly total: number;
    readonly verified: number;
    readonly unverified: number;
    readonly stale: number;
  };
}

const VALID_KINDS = new Set<string>(["http", "ws", "grpc", "llm", "voice", "image", "maps", "custom"]);
const VALID_PROVIDERS = new Set<string>(["emulate-builtin", "vibestack-custom", "local-model", "canned-fixture"]);
const VALID_STATUSES = new Set<string>(["verified", "unverified", "stale"]);

function normalizeRelPosix(file: string): string {
  return file.replaceAll("\\", "/").replace(/^\.\//, "").replace(/\/+$/, "");
}

function hasControlOrWhitespace(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x20 || code === 0x7f || /\s/.test(value[i]!)) return true;
  }
  return false;
}

function normalizeContractFileEntry(file: string, source?: string, index?: number): string {
  const prefix = source !== undefined && index !== undefined ? `${source}: entries[${index}].files ` : "";
  if (!file.trim() || file.includes("\0")) {
    throw new Error(`${prefix}Emulator contract file path must be non-empty`);
  }
  if (file.endsWith("/") || file.endsWith("\\") || file === "." || file.endsWith("/.") || file.endsWith("\\.")) {
    throw new Error(`${prefix}Emulator contract file path must not name a directory: ${file}`);
  }
  if (path.isAbsolute(file) || file.startsWith("/") || file.startsWith("\\") || /^[a-zA-Z]:(?:[\\/]|$)/.test(file)) {
    throw new Error(`${prefix}Emulator contract file must be relative to project root: ${file}`);
  }
  const relPosix = file.replaceAll("\\", "/").replace(/^(?:\.\/)+/, "");
  const lexNorm = path.posix.normalize(relPosix);
  if (lexNorm === ".." || lexNorm.startsWith("../")) {
    throw new Error(`${prefix}Emulator contract file escapes project root: ${file}`);
  }
  return relPosix;
}

function resolveManifestFilePath(root: string, manifestPath: string): string {
  if (typeof root !== "string" || !root.trim() || root.includes("\0")) {
    throw new Error("Project root must be a non-empty path");
  }
  if (typeof manifestPath !== "string" || !manifestPath.trim() || manifestPath.includes("\0")) {
    throw new Error("Manifest path must be a non-empty file path");
  }
  if (manifestPath.endsWith("/") || manifestPath.endsWith("\\") || /(?:^|[\\/])\.\.?$/.test(manifestPath)) {
    throw new Error(`${manifestPath}: manifest path must be a regular file, not a directory path`);
  }
  return path.isAbsolute(manifestPath) ? manifestPath : `${path.resolve(root)}${path.sep}${manifestPath}`;
}

function statWithMode(targetPath: string, label: string, followLinks: boolean): fs.Stats | undefined {
  try {
    return followLinks ? fs.statSync(targetPath) : fs.lstatSync(targetPath);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ENOENT") return undefined;
    if (code === "ENOTDIR" || code === "ELOOP") {
      throw new Error(`${label}: manifest path must be a regular file`, { cause: err });
    }
    throw err;
  }
}

function inspectManifestRegularFile(fullPath: string, manifestPath: string): boolean {
  const lstat = statWithMode(fullPath, manifestPath, false);
  if (!lstat) return false;
  const stat = statWithMode(fullPath, manifestPath, true);
  if (!stat) {
    throw new Error(`${manifestPath}: manifest path is a broken symbolic link`);
  }
  if (!stat.isFile()) {
    throw new Error(`${manifestPath}: manifest path must be a regular file`);
  }
  return true;
}

function validateEntry(raw: unknown, index: number, source: string): EmulatorEntry {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw new Error(`${source}: entries[${index}] must be an object`);
  }
  const rec = raw as Record<string, unknown>;
  if (typeof rec.service !== "string" || !rec.service.trim()) {
    throw new Error(`${source}: entries[${index}].service must be a non-empty string`);
  }
  if (typeof rec.kind !== "string" || !VALID_KINDS.has(rec.kind)) {
    throw new Error(`${source}: entries[${index}].kind must be one of ${[...VALID_KINDS].join(", ")}`);
  }
  if (typeof rec.provider !== "string" || !VALID_PROVIDERS.has(rec.provider)) {
    throw new Error(`${source}: entries[${index}].provider must be one of ${[...VALID_PROVIDERS].join(", ")}`);
  }
  if (typeof rec.baseUrlEnv !== "string") {
    throw new Error(`${source}: entries[${index}].baseUrlEnv must be a string`);
  }
  if (!Array.isArray(rec.files) || rec.files.some((f) => typeof f !== "string")) {
    throw new Error(`${source}: entries[${index}].files must be a string array`);
  }
  if (typeof rec.status !== "string" || !VALID_STATUSES.has(rec.status)) {
    throw new Error(`${source}: entries[${index}].status must be one of ${[...VALID_STATUSES].join(", ")}`);
  }
  if (typeof rec.contractHash !== "string") {
    throw new Error(`${source}: entries[${index}].contractHash must be a string`);
  }
  const verifiedEndpoints = Array.isArray(rec.verifiedEndpoints)
    ? rec.verifiedEndpoints.filter((ep): ep is string => typeof ep === "string")
    : undefined;
  let startCommand: string | undefined;
  if (rec.startCommand !== undefined) {
    if (typeof rec.startCommand !== "string" || !rec.startCommand.trim()) {
      throw new Error(`${source}: entries[${index}].startCommand must be a non-empty string`);
    }
    startCommand = rec.startCommand.trim();
  }
  let port: number | undefined;
  if (rec.port !== undefined) {
    if (typeof rec.port !== "number" || !Number.isInteger(rec.port) || rec.port < 1 || rec.port > 65535) {
      throw new Error(`${source}: entries[${index}].port must be an integer between 1 and 65535`);
    }
    port = rec.port;
  }
  let healthPath: string | undefined;
  if (rec.healthPath !== undefined) {
    if (typeof rec.healthPath !== "string" || !rec.healthPath.trim()) {
      throw new Error(`${source}: entries[${index}].healthPath must be a non-empty string`);
    }
    const trimmedHealth = rec.healthPath.trim();
    if (
      hasControlOrWhitespace(trimmedHealth) ||
      trimmedHealth.includes("\\") ||
      /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmedHealth)
    ) {
      throw new Error(`${source}: entries[${index}].healthPath must be a relative origin-bound path`);
    }
    const candidateHealth = trimmedHealth.startsWith("/") ? trimmedHealth : `/${trimmedHealth}`;
    let parsedHealth: URL;
    try {
      parsedHealth = new URL(candidateHealth, "http://127.0.0.1");
    } catch (err) {
      throw new Error(`${source}: entries[${index}].healthPath must be a relative origin-bound path`, { cause: err });
    }
    if (candidateHealth.startsWith("//") || parsedHealth.origin !== "http://127.0.0.1") {
      throw new Error(`${source}: entries[${index}].healthPath must be a relative origin-bound path`);
    }
    healthPath = candidateHealth;
  }

  return {
    service: rec.service.trim(),
    kind: rec.kind as EmulatorKind,
    provider: rec.provider as EmulatorProvider,
    baseUrlEnv: rec.baseUrlEnv,
    ...(typeof rec.docsUrl === "string" ? { docsUrl: rec.docsUrl } : {}),
    files: (rec.files as string[]).map((f) => normalizeContractFileEntry(f, source, index)),
    status: rec.status as EmulatorVerificationStatus,
    contractHash: rec.contractHash,
    ...(typeof rec.verifiedAt === "string" ? { verifiedAt: rec.verifiedAt } : {}),
    ...(verifiedEndpoints ? { verifiedEndpoints } : {}),
    ...(typeof rec.capturesDir === "string" ? { capturesDir: normalizeRelPosix(rec.capturesDir) } : {}),
    ...(typeof rec.notes === "string" ? { notes: rec.notes } : {}),
    ...(startCommand ? { startCommand } : {}),
    ...(port !== undefined ? { port } : {}),
    ...(healthPath ? { healthPath } : {}),
  };
}

function normalizeOptionalStringList(
  raw: unknown,
  fieldName: string,
  source: string,
  transform: (item: string) => string,
): readonly string[] | undefined {
  if (raw === undefined) return undefined;
  if (!Array.isArray(raw) || raw.some((item) => typeof item !== "string")) {
    throw new Error(`${source}: ${fieldName} must be a string array`);
  }
  const normalized = [...new Set(raw.map((item) => transform(item.trim())).filter(Boolean))].sort();
  return normalized.length > 0 ? normalized : undefined;
}

const NON_FILE_OPEN_CODES = new Set(["EISDIR", "ENOTDIR", "ELOOP", "ENXIO", "EOPNOTSUPP", "ENODEV"]);

/** Load and validate `emulators/manifest.json` (returning an empty manifest if absent). */
export function loadManifest(root: string, manifestPath = DEFAULT_MANIFEST_PATH): EmulatorManifest {
  const fullPath = resolveManifestFilePath(root, manifestPath);
  const openFlags = fs.constants.O_RDONLY | (fs.constants.O_NONBLOCK ?? 0);
  let fd: number;
  try {
    fd = fs.openSync(fullPath, openFlags);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ENOENT") {
      if (statWithMode(fullPath, manifestPath, false)?.isSymbolicLink()) {
        throw new Error(`${manifestPath}: manifest path is a broken symbolic link`, { cause: err });
      }
      return { version: 1, entries: [] };
    }
    if (code && NON_FILE_OPEN_CODES.has(code)) {
      throw new Error(`${manifestPath}: manifest path must be a regular file`, { cause: err });
    }
    throw err;
  }
  let text: string;
  try {
    if (!fs.fstatSync(fd).isFile()) {
      throw new Error(`${manifestPath}: manifest path must be a regular file`);
    }
    text = fs.readFileSync(fd, "utf8");
  } finally {
    fs.closeSync(fd);
  }
  const raw: unknown = JSON.parse(text);
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw new Error(`${manifestPath}: manifest must be a JSON object`);
  }
  const rec = raw as Record<string, unknown>;
  if (rec.version !== 1) {
    throw new Error(`${manifestPath}: unsupported manifest version ${String(rec.version)}`);
  }
  if (!Array.isArray(rec.entries)) {
    throw new Error(`${manifestPath}: entries must be an array`);
  }
  const ignoreHosts = normalizeOptionalStringList(rec.ignoreHosts, "ignoreHosts", manifestPath, (h) => h.toLowerCase());
  const ignoreDirs = normalizeOptionalStringList(rec.ignoreDirs, "ignoreDirs", manifestPath, normalizeRelPosix);
  return {
    version: 1,
    entries: rec.entries.map((entry, idx) => validateEntry(entry, idx, manifestPath)),
    ...(ignoreHosts ? { ignoreHosts } : {}),
    ...(ignoreDirs ? { ignoreDirs } : {}),
  };
}

/** Atomically write `emulators/manifest.json` with deterministically sorted entries. */
export function saveManifest(root: string, manifest: EmulatorManifest, manifestPath = DEFAULT_MANIFEST_PATH): string {
  const fullPath = resolveManifestFilePath(root, manifestPath);
  inspectManifestRegularFile(fullPath, manifestPath);
  const ignoreHosts = manifest.ignoreHosts
    ? [...new Set(manifest.ignoreHosts.map((h) => h.trim().toLowerCase()).filter(Boolean))].sort()
    : undefined;
  const ignoreDirs = manifest.ignoreDirs
    ? [...new Set(manifest.ignoreDirs.map((d) => normalizeRelPosix(d.trim())).filter(Boolean))].sort()
    : undefined;
  const sorted: EmulatorManifest = {
    version: 1,
    entries: [...manifest.entries].sort((a, b) => a.service.localeCompare(b.service)),
    ...(ignoreHosts && ignoreHosts.length > 0 ? { ignoreHosts } : {}),
    ...(ignoreDirs && ignoreDirs.length > 0 ? { ignoreDirs } : {}),
  };
  saveJsonAtomic(fullPath, sorted);
  return fullPath;
}

/** Return a new manifest with `entry` inserted or replacing the existing entry for `entry.service`. */
export function upsertManifestEntry(manifest: EmulatorManifest, entry: EmulatorEntry): EmulatorManifest {
  const filtered = manifest.entries.filter((e) => e.service !== entry.service);
  filtered.push(entry);
  filtered.sort((a, b) => a.service.localeCompare(b.service));
  return {
    version: 1,
    entries: filtered,
    ...(manifest.ignoreHosts ? { ignoreHosts: manifest.ignoreHosts } : {}),
    ...(manifest.ignoreDirs ? { ignoreDirs: manifest.ignoreDirs } : {}),
  };
}

function isOutsideRoot(rootDir: string, targetPath: string, disallowRootItself: boolean): boolean {
  const rel = path.relative(rootDir, targetPath);
  return (disallowRootItself && rel === "") || rel === ".." || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel);
}

function resolveCanonicalTarget(targetPath: string, relLabel: string, depth = 0): string {
  if (depth > 40) {
    throw new Error(`Emulator contract file escapes project root via symlink: ${relLabel}`);
  }
  const suffix: string[] = [];
  let current = targetPath;
  while (true) {
    let lstat: fs.Stats | undefined;
    try {
      lstat = fs.lstatSync(current);
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code === "ENOENT" || code === "ENOTDIR") {
        lstat = undefined;
      } else if (code === "ELOOP") {
        throw new Error(`Emulator contract file escapes project root via symlink: ${relLabel}`, { cause: err });
      } else {
        throw err;
      }
    }
    if (lstat !== undefined) {
      if (lstat.isSymbolicLink()) {
        const linkTarget = path.resolve(path.dirname(current), fs.readlinkSync(current));
        const nextPath = suffix.length > 0 ? path.resolve(linkTarget, ...suffix) : linkTarget;
        return resolveCanonicalTarget(nextPath, relLabel, depth + 1);
      }
      let realCurrent: string;
      try {
        realCurrent = fs.realpathSync(current);
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === "ELOOP") {
          throw new Error(`Emulator contract file escapes project root via symlink: ${relLabel}`, { cause: err });
        }
        throw err;
      }
      return suffix.length > 0 ? path.resolve(realCurrent, ...suffix) : realCurrent;
    }
    const parent = path.dirname(current);
    if (parent === current) {
      return suffix.length > 0 ? path.resolve(current, ...suffix) : current;
    }
    suffix.unshift(path.basename(current));
    current = parent;
  }
}

function resolveSafeContractPath(resolvedRoot: string, rel: string): string {
  const normalizedRel = normalizeContractFileEntry(rel);
  const canonicalRoot = fs.existsSync(resolvedRoot) ? fs.realpathSync(resolvedRoot) : resolvedRoot;
  let current = canonicalRoot;
  let crossedSymlink = false;
  const parts = normalizedRel.split("/").filter((seg) => seg.length > 0 && seg !== ".");
  for (let i = 0; i < parts.length; i += 1) {
    const seg = parts[i]!;
    const candidate = path.resolve(current, seg);
    if (seg !== "..") {
      const resolved = resolveCanonicalTarget(candidate, rel);
      if (resolved !== candidate) crossedSymlink = true;
      current = resolved;
    } else {
      current = candidate;
    }
    const isLast = i === parts.length - 1;
    if (isOutsideRoot(canonicalRoot, current, isLast)) {
      throw new Error(`Emulator contract file escapes project root${crossedSymlink ? " via symlink" : ""}: ${rel}`);
    }
  }
  if (isOutsideRoot(canonicalRoot, current, true)) {
    throw new Error(`Emulator contract file escapes project root${crossedSymlink ? " via symlink" : ""}: ${rel}`);
  }
  return current;
}

function readRegularFileBufferNonBlocking(filePath: string): Buffer | undefined {
  const openFlags = fs.constants.O_RDONLY | (fs.constants.O_NONBLOCK ?? 0);
  let fd: number;
  try {
    fd = fs.openSync(filePath, openFlags);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ENOENT" || (code !== undefined && NON_FILE_OPEN_CODES.has(code))) {
      return undefined;
    }
    throw err;
  }
  try {
    return fs.fstatSync(fd).isFile() ? fs.readFileSync(fd) : undefined;
  } finally {
    fs.closeSync(fd);
  }
}

function inspectContractFiles(
  root: string,
  files: readonly string[],
): { readonly contractHash: string; readonly missingFiles: readonly string[] } {
  const resolvedRoot = path.resolve(root);
  const hash = createHash("sha256");
  hash.update("vibestack-emulator-contract-v1\0");
  const normalized = [...new Set(files.map((f) => normalizeContractFileEntry(f)))].sort();
  const missingFiles: string[] = [];
  for (const rel of normalized) {
    const abs = resolveSafeContractPath(resolvedRoot, rel);
    hash.update(`F:${rel}\0`);
    const content = readRegularFileBufferNonBlocking(abs);
    if (content !== undefined) {
      hash.update(content);
    } else {
      missingFiles.push(rel);
      hash.update("<missing>");
    }
    hash.update("\0");
  }
  return { contractHash: hash.digest("hex"), missingFiles };
}

/** Compute deterministic SHA-256 hash over an emulator's source/fixture files relative to `root`. */
export function computeContractHash(root: string, files: readonly string[]): string {
  return inspectContractFiles(root, files).contractHash;
}

/**
 * Resolve every manifest entry against current files on disk.
 * Any `"verified"` entry whose current `contractHash` differs from its stored `contractHash`
 * (or whose referenced files are missing) automatically resolves to `"stale"`.
 */
export function resolveManifestStatus(
  root: string,
  manifest: EmulatorManifest,
  manifestPath = DEFAULT_MANIFEST_PATH,
): ResolvedManifestStatus {
  const fullPath = resolveManifestFilePath(root, manifestPath);
  const exists = inspectManifestRegularFile(fullPath, manifestPath);

  let verified = 0;
  let unverified = 0;
  let stale = 0;

  const entries: ResolvedEmulatorEntry[] = manifest.entries.map((entry) => {
    const { contractHash: currentContractHash, missingFiles } = inspectContractFiles(root, entry.files);

    let effectiveStatus: EmulatorVerificationStatus = entry.status;
    let reason: string | undefined;

    if (entry.status === "verified") {
      if (entry.files.length === 0) {
        effectiveStatus = "unverified";
        reason = "no emulator files listed in manifest";
      } else if (missingFiles.length > 0) {
        effectiveStatus = "stale";
        reason = `missing emulator files: ${missingFiles.join(", ")}`;
      } else if (entry.contractHash !== currentContractHash) {
        effectiveStatus = "stale";
        reason = "contractHash changed since last verification";
      }
    } else if (entry.status === "unverified") {
      reason = "unverified against real API";
    } else if (entry.status === "stale") {
      reason = "marked stale; re-verify against real API";
    }

    if (effectiveStatus === "verified") verified += 1;
    else if (effectiveStatus === "unverified") unverified += 1;
    else stale += 1;

    return {
      ...entry,
      currentContractHash,
      effectiveStatus,
      missingFiles,
      ...(reason ? { reason } : {}),
    };
  });

  return {
    manifestPath: normalizeRelPosix(manifestPath),
    exists,
    entries,
    summary: {
      total: entries.length,
      verified,
      unverified,
      stale,
    },
  };
}

// ---------------------------------------------------------------------------
// 2. External service codebase auditor
// ---------------------------------------------------------------------------

/** Single external-service reference discovered in source code. */
export interface ExternalServiceReference {
  readonly kind: "url" | "env" | "sdk" | "http-client";
  readonly service: string;
  readonly value: string;
  readonly file: string;
  readonly line: number;
}

/** Aggregated external service finding cross-referenced against `emulators/manifest.json`. */
export interface AuditedExternalService {
  readonly service: string;
  readonly covered: boolean;
  readonly manifestEntry?: ResolvedEmulatorEntry;
  readonly references: readonly ExternalServiceReference[];
}

/** Full result returned by {@link auditExternalServices}. */
export interface ExternalServiceAudit {
  readonly ok: boolean;
  readonly root: string;
  readonly scannedFiles: number;
  readonly manifest: ResolvedManifestStatus;
  readonly services: readonly AuditedExternalService[];
  readonly covered: readonly AuditedExternalService[];
  readonly uncovered: readonly AuditedExternalService[];
  readonly httpClients: readonly ExternalServiceReference[];
  readonly warnings: readonly string[];
}

/** Options for {@link auditExternalServices}. */
export interface AuditExternalServicesOptions {
  readonly manifestPath?: string;
  /** Override directories to scan (relative to `root`). Defaults to workspace `src/` directories. */
  readonly scanDirs?: readonly string[];
  /** Additional hostnames (exact or `*.domain`) to ignore beyond `manifest.ignoreHosts`. */
  readonly ignoreHosts?: readonly string[];
  /** Additional relative directories to ignore beyond `manifest.ignoreDirs`. */
  readonly ignoreDirs?: readonly string[];
}

const KNOWN_SDK_TO_SERVICE: Readonly<Record<string, string>> = {
  openai: "openai",
  "@anthropic-ai/sdk": "anthropic",
  "@google/genai": "google-ai",
  "@google/generative-ai": "google-ai",
  stripe: "stripe",
  "@slack/web-api": "slack",
  "@slack/bolt": "slack",
  cartesia: "cartesia",
  "@cartesia/cartesia-js": "cartesia",
  "google-maps": "google-maps",
  "@googlemaps/google-maps-services-js": "google-maps",
  googleapis: "google",
  twilio: "twilio",
  resend: "resend",
  "@sendgrid/mail": "sendgrid",
  elevenlabs: "elevenlabs",
  "@elevenlabs/elevenlabs-js": "elevenlabs",
  "@deepgram/sdk": "deepgram",
  "livekit-server-sdk": "livekit",
  "livekit-client": "livekit",
  cloudflare: "cloudflare",
  "@linear/sdk": "linear",
  octokit: "github",
  grammy: "telegram",
  telegraf: "telegram",
  "node-telegram-bot-api": "telegram",
  "@clerk/backend": "clerk",
  "posthog-node": "posthog",
  "@sentry/node": "sentry",
  algoliasearch: "algolia",
  "@upstash/redis": "upstash",
  "firebase-admin": "firebase",
};

const KNOWN_HOST_TO_SERVICE: readonly [RegExp, string][] = [
  [/openai\.com$/i, "openai"],
  [/anthropic\.com$/i, "anthropic"],
  [/cerebras\.ai$/i, "cerebras"],
  [/stripe\.com$/i, "stripe"],
  [/slack\.com$/i, "slack"],
  [/telegram\.org$/i, "telegram"],
  [/cartesia\.ai$/i, "cartesia"],
  [/maps\.googleapis\.com$/i, "google-maps"],
  [/maps\.google\.com$/i, "google-maps"],
  [/connectivitycheck\.gstatic\.com$/i, "connectivity-check"],
  [/googleapis\.com$/i, "google"],
  [/twilio\.com$/i, "twilio"],
  [/resend\.com$/i, "resend"],
  [/elevenlabs\.io$/i, "elevenlabs"],
  [/deepgram\.com$/i, "deepgram"],
  [/cloudflare\.com$/i, "cloudflare"],
  [/github\.com$/i, "github"],
  [/linear\.app$/i, "linear"],
];

const IGNORED_URL_HOSTS = new Set([
  "localhost",
  "127.0.0.1",
  "0.0.0.0",
  "::1",
  "[::1]",
  "example.com",
  "example.org",
  "example.net",
  "www.w3.org",
  "w3.org",
  "json-schema.org",
  "spdx.org",
  "developer.mozilla.org",
  "schemas.xmlsoap.org",
]);

const SKIP_DIR_NAMES = new Set([
  "node_modules",
  "dist",
  "gen",
  ".git",
  ".cache",
  ".spec-cache",
  ".studio",
  "coverage",
  "target",
  ".venv",
  "venv",
  "__pycache__",
  ".pytest_cache",
  ".mypy_cache",
  ".ruff_cache",
  "out",
  "cache",
  "broadcast",
  "lib",
  ".build",
  "DerivedData",
  ".gradle",
  "build",
]);
const SOURCE_FILE_RE = /\.(?:[mc]?ts|tsx|[mc]?jsx?|vibex?|rs|py|sol|swift|kt)$/;
const IMPORT_SPECIFIER_RE = /(?:from\s+|import\s*\(\s*|require\s*\(\s*)["']([^"']+)["']/g;
const URL_LITERAL_RE = /["'`]((?:https?|wss?|grpcs?):\/\/[^\s"'`<>)]+)["'`]/g;
const ENV_PATTERN_RE = /\b([A-Z][A-Z0-9_]{1,40}_(?:API_KEY|BASE_URL|API_URL|SECRET_KEY|WEBHOOK_SECRET|ACCESS_TOKEN|BOT_TOKEN))\b/g;
const BASE_URL_ENV_RE = /_(?:BASE_URL|API_URL)$/;

const RUST_SDK_TO_SERVICE: Readonly<Record<string, string>> = {
  async_openai: "openai",
  anthropic_sdk: "anthropic",
  async_stripe: "stripe",
  octocrab: "github",
  slack_morphism: "slack",
  teloxide: "telegram",
};

const PYTHON_SDK_TO_SERVICE: Readonly<Record<string, string>> = {
  openai: "openai",
  anthropic: "anthropic",
  "google.genai": "google-ai",
  stripe: "stripe",
  slack_sdk: "slack",
  twilio: "twilio",
  resend: "resend",
  boto3: "aws",
  botocore: "aws",
  github: "github",
  cartesia: "cartesia",
  elevenlabs: "elevenlabs",
  deepgram: "deepgram",
  sendgrid: "sendgrid",
};

const SWIFT_SDK_TO_SERVICE: Readonly<Record<string, string>> = {
  Stripe: "stripe",
  StripePaymentSheet: "stripe",
  OpenAI: "openai",
};

const KOTLIN_SDK_PREFIX_TO_SERVICE: readonly [string, string][] = [
  ["com.stripe", "stripe"],
  ["com.openai", "openai"],
  ["software.amazon.awssdk", "aws"],
];

const RUST_HTTP_CLIENTS = new Set(["reqwest", "ureq", "hyper", "hyper_util", "tonic", "tokio_tungstenite", "isahc", "surf"]);
const PYTHON_HTTP_CLIENTS = new Set(["httpx", "aiohttp", "requests", "urllib3", "websockets", "grpc", "grpcio"]);

function inferPythonOutboundClient(modPath: string, imported?: string): string | undefined {
  if (modPath === "urllib.request" || modPath.startsWith("urllib.request.")) return "urllib.request";
  if (modPath === "urllib" && imported && /\brequest\b/.test(imported)) return "urllib.request";
  const top = modPath.split(".")[0]!;
  if (PYTHON_HTTP_CLIENTS.has(top)) return top;
  return undefined;
}

const RUST_USE_OR_EXTERN_RE = /\b(?:use|extern\s+crate)\s+([A-Za-z_][A-Za-z0-9_]*)/g;
const RUST_QUALIFIED_HTTP_RE = /\b(reqwest|ureq|hyper|hyper_util|tonic|tokio_tungstenite|isahc|surf)::/g;
const PY_FROM_IMPORT_RE = /^\s*from\s+([A-Za-z_][A-Za-z0-9_.]*)\s+import\s+(.+)$/;
const PY_IMPORT_RE = /^\s*import\s+(.+)$/;
const SWIFT_IMPORT_RE = /^\s*(?:@testable\s+)?import\s+(?:(?:typealias|struct|class|enum|protocol|let|var|func)\s+)?([A-Za-z_][A-Za-z0-9_]*)/;
const SWIFT_HTTP_RE = /\b(URLSession)\b/g;
const KOTLIN_IMPORT_RE = /^\s*import\s+([A-Za-z_][A-Za-z0-9_.*]*)/;
const KOTLIN_HTTP_RE = /\b(OkHttpClient)\b/g;

function normalizeServiceSlug(raw: string): string {
  return raw
    .toLowerCase()
    .replaceAll("_", "-")
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function inferServiceFromSdk(specifier: string): string | undefined {
  if (specifier.startsWith(".") || specifier.startsWith("/") || specifier.startsWith("node:")) return undefined;
  const parts = specifier.split("/");
  const pkgName = specifier.startsWith("@") && parts.length >= 2 ? `${parts[0]}/${parts[1]}` : parts[0]!;
  if (Object.hasOwn(KNOWN_SDK_TO_SERVICE, pkgName)) return KNOWN_SDK_TO_SERVICE[pkgName];
  if (pkgName.startsWith("@aws-sdk/")) return "aws";
  if (pkgName.startsWith("@octokit/")) return "github";
  return undefined;
}

function inferServiceFromRustCrate(crateName: string): string | undefined {
  if (Object.hasOwn(RUST_SDK_TO_SERVICE, crateName)) return RUST_SDK_TO_SERVICE[crateName];
  if (crateName.startsWith("aws_sdk_")) return "aws";
  return undefined;
}

function inferServiceFromPythonModule(modPath: string): string | undefined {
  if (Object.hasOwn(PYTHON_SDK_TO_SERVICE, modPath)) return PYTHON_SDK_TO_SERVICE[modPath];
  const segments = modPath.split(".");
  if (segments.length >= 2) {
    const two = `${segments[0]}.${segments[1]}`;
    if (Object.hasOwn(PYTHON_SDK_TO_SERVICE, two)) return PYTHON_SDK_TO_SERVICE[two];
  }
  const top = segments[0]!;
  if (Object.hasOwn(PYTHON_SDK_TO_SERVICE, top)) return PYTHON_SDK_TO_SERVICE[top];
  return undefined;
}

function inferServiceFromKotlinImport(importPath: string): string | undefined {
  for (const [prefix, service] of KOTLIN_SDK_PREFIX_TO_SERVICE) {
    if (importPath === prefix || importPath.startsWith(`${prefix}.`)) return service;
  }
  return undefined;
}

function inferHttpClientFromKotlinImport(importPath: string): string | undefined {
  if (importPath === "okhttp3" || importPath.startsWith("okhttp3.")) return "okhttp3";
  if (importPath === "io.ktor.client" || importPath.startsWith("io.ktor.client.")) return "ktor";
  if (importPath === "retrofit2" || importPath.startsWith("retrofit2.")) return "retrofit2";
  return undefined;
}

const SKIP_FIXTURE_FILE_RE = /\.(?:meta|stories)\.[mc]?[tj]sx?$/i;

function isReservedRfc2606Host(lowerHost: string): boolean {
  return (
    lowerHost === "invalid" ||
    lowerHost.endsWith(".invalid") ||
    lowerHost === "example" ||
    lowerHost.endsWith(".example") ||
    lowerHost === "example.com" ||
    lowerHost.endsWith(".example.com") ||
    lowerHost === "example.org" ||
    lowerHost.endsWith(".example.org") ||
    lowerHost === "example.net" ||
    lowerHost.endsWith(".example.net") ||
    lowerHost === "test" ||
    lowerHost.endsWith(".test") ||
    lowerHost === "localhost" ||
    lowerHost.endsWith(".localhost") ||
    lowerHost.endsWith(".local")
  );
}

function isIgnoredHost(lowerHost: string, ignoreHosts: readonly string[]): boolean {
  for (const pattern of ignoreHosts) {
    const clean = pattern.startsWith("*.") ? pattern.slice(2) : pattern;
    if (!clean) continue;
    if (lowerHost === clean || lowerHost.endsWith(`.${clean}`)) return true;
  }
  return false;
}

function isIgnoredDir(relPath: string, ignoreDirs: readonly string[]): boolean {
  const norm = normalizeRelPosix(relPath);
  for (const dir of ignoreDirs) {
    if (norm === dir || norm.startsWith(`${dir}/`)) return true;
  }
  return false;
}

function inferServiceFromHost(hostname: string, pathname: string, ignoreHosts: readonly string[]): string | undefined {
  const lower = hostname.toLowerCase();
  if (IGNORED_URL_HOSTS.has(lower) || isReservedRfc2606Host(lower) || isIgnoredHost(lower, ignoreHosts)) return undefined;
  if (lower === "maps.googleapis.com" || (lower.endsWith("googleapis.com") && pathname.includes("/maps"))) {
    return "google-maps";
  }
  for (const [regex, service] of KNOWN_HOST_TO_SERVICE) {
    if (regex.test(lower)) return service;
  }
  const labels = lower.split(".").filter(Boolean);
  if (labels.length >= 2) {
    const core = labels[labels.length - 2]!;
    if (core && core !== "co" && core !== "com") return normalizeServiceSlug(core);
  }
  return normalizeServiceSlug(lower);
}

function inferServiceFromEnv(envVar: string): string {
  const stripped = envVar
    .replace(/^(?:VITE|NEXT_PUBLIC|PUBLIC)_/, "")
    .replace(
      /_(?:API_KEY|BASE_URL|API_URL|SECRET_KEY|WEBHOOK_SECRET|ACCESS_TOKEN|BOT_TOKEN)$/,
      "",
    );
  return normalizeServiceSlug(stripped);
}

function parsePnpmWorkspaceGlobs(root: string): { readonly includes: string[]; readonly excludes: string[] } | undefined {
  const wsFile = path.join(root, "pnpm-workspace.yaml");
  if (!fs.existsSync(wsFile)) return undefined;
  const content = fs.readFileSync(wsFile, "utf8");
  const includes: string[] = [];
  const excludes: string[] = [];
  let inPackages = false;
  for (const rawLine of content.split(/\r?\n/)) {
    const noComment = rawLine.replace(/#.*$/, "");
    if (!noComment.trim()) continue;
    if (/^\s*packages\s*:\s*$/.test(noComment)) {
      inPackages = true;
      continue;
    }
    if (inPackages) {
      if (!/^\s/.test(noComment)) {
        inPackages = false;
        continue;
      }
      const itemMatch = /^\s*-\s*(.+?)\s*$/.exec(noComment);
      if (!itemMatch) continue;
      let val = itemMatch[1]!.trim();
      if ((val.startsWith("'") && val.endsWith("'")) || (val.startsWith('"') && val.endsWith('"'))) {
        val = val.slice(1, -1);
      }
      val = val.trim();
      if (!val) continue;
      if (val.startsWith("!")) excludes.push(normalizeRelPosix(val.slice(1)));
      else includes.push(normalizeRelPosix(val));
    }
  }
  return includes.length > 0 ? { includes, excludes } : undefined;
}

function expandWorkspacePattern(root: string, pattern: string): string[] {
  const clean = normalizeRelPosix(pattern);
  if (!clean) return [];
  if (!clean.includes("*") && !clean.includes("?") && !clean.includes("[")) {
    const full = path.join(root, clean);
    return fs.statSync(full, { throwIfNoEntry: false })?.isDirectory() ? [clean] : [];
  }
  const results: string[] = [];
  try {
    for (const match of fs.globSync(clean, { cwd: root })) {
      const norm = normalizeRelPosix(match);
      if (!norm) continue;
      if (norm.split("/").some((seg) => SKIP_DIR_NAMES.has(seg))) continue;
      if (fs.statSync(path.join(root, norm), { throwIfNoEntry: false })?.isDirectory()) {
        results.push(norm);
      }
    }
  } catch {
    return [];
  }
  return results.sort();
}

export function readPnpmWorkspaceDirs(root: string): string[] | undefined {
  const ws = parsePnpmWorkspaceGlobs(root);
  if (!ws) return undefined;
  const excluded = new Set<string>();
  for (const pat of ws.excludes) {
    for (const expanded of expandWorkspacePattern(root, pat)) excluded.add(expanded);
  }
  const isExcluded = (pkgDir: string): boolean => {
    if (excluded.has(pkgDir)) return true;
    for (const ex of excluded) {
      if (pkgDir.startsWith(`${ex}/`)) return true;
    }
    return false;
  };
  const dirs = new Set<string>();
  for (const pat of ws.includes) {
    for (const pkgDir of expandWorkspacePattern(root, pat)) {
      if (!isExcluded(pkgDir)) dirs.add(pkgDir);
    }
  }
  return [...dirs].sort();
}

function parseFoundrySrcDir(root: string): string {
  const foundryPath = path.join(root, "foundry.toml");
  if (!fs.existsSync(foundryPath)) return "src";
  try {
    const text = fs.readFileSync(foundryPath, "utf8");
    const match = /^\s*src\s*=\s*["']([^"']+)["']/m.exec(text);
    if (match?.[1]?.trim()) return normalizeRelPosix(match[1].trim());
  } catch { /* ignore unreadable foundry.toml */ }
  return "src";
}

function parseGradleIncludedModules(root: string): string[] {
  const modules: string[] = [];
  for (const name of ["settings.gradle.kts", "settings.gradle"]) {
    const filePath = path.join(root, name);
    if (!fs.existsSync(filePath)) continue;
    try {
      const text = fs.readFileSync(filePath, "utf8");
      for (const callMatch of text.matchAll(/\binclude\s*(?:\(([^)]*)\)|([^\r\n]+))/g)) {
        const argList = callMatch[1] ?? callMatch[2] ?? "";
        for (const strMatch of argList.matchAll(/["']([^"']+)["']/g)) {
          const raw = strMatch[1]!.trim().replace(/^:+/, "");
          if (!raw) continue;
          const rel = normalizeRelPosix(raw.replaceAll(":", "/"));
          if (rel && !rel.startsWith("..")) modules.push(rel);
        }
      }
    } catch { /* ignore unreadable settings.gradle */ }
  }
  return [...new Set(modules)];
}

function createTruffleRegexTracker(): { push: (chunk: string) => void; allowed: () => boolean } {
  let seenNonWs = false;
  let lastNonWs = "";
  let prevRawBeforeLastNonWs = "";
  let prevRaw = "";
  let runActive = false;
  let wordStarted = false;
  let wordText = "";
  let wordOverflow = false;
  let beforeWord = "";
  const parenWords: Array<string | undefined> = [];
  let lastClosedWord: string | undefined;
  let lastClosedMatched = false;
  const isWs = (ch: string): boolean => ch === " " || ch === "\n" || ch === "\t" || ch === "\r" || ch === "\f" || ch === "\v" || (ch > "~" && /\s/.test(ch));
  const isWordChar = (ch: string): boolean => (ch >= "a" && ch <= "z") || (ch >= "A" && ch <= "Z") || (ch >= "0" && ch <= "9") || ch === "_" || ch === "$";
  const isWordStart = (ch: string): boolean => (ch >= "a" && ch <= "z") || (ch >= "A" && ch <= "Z") || ch === "_" || ch === "$";
  const push = (chunk: string): void => {
    for (const ch of chunk) {
      if (ch === "(") {
        parenWords.push(isWordChar(lastNonWs) && wordStarted && !wordOverflow ? wordText : undefined);
      } else if (ch === ")") {
        lastClosedMatched = parenWords.length > 0;
        lastClosedWord = parenWords.pop();
      }
      if (isWordChar(ch)) {
        if (!runActive) {
          wordStarted = isWordStart(ch);
          wordText = wordStarted ? ch : "";
          wordOverflow = false;
          beforeWord = lastNonWs;
        } else if (!wordStarted) {
          if (isWordStart(ch)) {
            wordStarted = true;
            wordText = ch;
            beforeWord = prevRaw;
          }
        } else if (wordText.length < 11) {
          wordText += ch;
        } else {
          wordOverflow = true;
        }
        runActive = true;
      } else {
        runActive = false;
      }
      if (!isWs(ch)) {
        seenNonWs = true;
        prevRawBeforeLastNonWs = prevRaw;
        lastNonWs = ch;
      }
      prevRaw = ch;
    }
  };
  const allowed = (): boolean => {
    if (!seenNonWs) return true;
    if ((lastNonWs === "+" && prevRawBeforeLastNonWs === "+") || (lastNonWs === "-" && prevRawBeforeLastNonWs === "-")) return false;
    if (isWordChar(lastNonWs)) {
      if (!wordStarted) return false;
      if (beforeWord === ".") return false;
      return !wordOverflow && ["return", "typeof", "case", "in", "of", "new", "delete", "void", "instanceof", "yield", "await", "throw", "do", "else"].includes(wordText);
    }
    if (lastNonWs === ")") {
      return lastClosedMatched && lastClosedWord !== undefined && ["if", "while", "for", "with", "catch", "switch"].includes(lastClosedWord);
    }
    return "(=:,!&|?{};+-*%<>^~".includes(lastNonWs);
  };
  return { push, allowed };
}

function stripTruffleComments(text: string): string {
  let out = "";
  const tracker = createTruffleRegexTracker();
  const emit = (chunk: string): void => { out += chunk; tracker.push(chunk); };
  const stack: Array<{ kind: "template" } | { kind: "expr"; depth: number }> = [];
  let quote: string | undefined;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    const top = stack[stack.length - 1];
    if (quote) {
      emit(ch);
      if (ch === "\\" && i + 1 < text.length) emit(text[++i]!);
      else if (ch === quote) quote = undefined;
      continue;
    }
    if (top?.kind === "template") {
      if (ch === "\\" && i + 1 < text.length) { emit(ch + text[++i]!); continue; }
      if (ch === "`") { stack.pop(); emit(ch); continue; }
      if (ch === "$" && text[i + 1] === "{") { stack.push({ kind: "expr", depth: 1 }); emit("${"); i++; continue; }
      emit(ch);
      continue;
    }
    if (ch === '"' || ch === "'") { quote = ch; emit(ch); continue; }
    if (ch === "`") { stack.push({ kind: "template" }); emit(ch); continue; }
    if (ch === "{" && top?.kind === "expr") { top.depth++; emit(ch); continue; }
    if (ch === "}" && top?.kind === "expr") {
      top.depth--;
      if (top.depth === 0) stack.pop();
      emit(ch);
      continue;
    }
    if (ch === "/" && text[i + 1] === "/") {
      while (i < text.length && text[i] !== "\n") i++;
      emit("\n");
      continue;
    }
    if (ch === "/" && text[i + 1] === "*") {
      i += 2;
      while (i < text.length && !(text[i] === "*" && text[i + 1] === "/")) i++;
      i++;
      emit(" ");
      continue;
    }
    if (ch === "/" && tracker.allowed()) {
      let inClass = false;
      emit(ch);
      for (i++; i < text.length && text[i] !== "\n"; i++) {
        const c = text[i]!;
        emit(c);
        if (c === "\\" && i + 1 < text.length) { emit(text[++i]!); continue; }
        if (c === "[") inClass = true;
        else if (c === "]") inClass = false;
        else if (c === "/" && !inClass) break;
      }
      continue;
    }
    emit(ch);
  }
  return out;
}

function maskTruffleStrings(text: string): string {
  const chars = text.split("");
  const maskSpan = (from: number, to: number): void => {
    if (text.slice(from, to) === "contracts_directory") {
      let prev = from - 2;
      while (prev >= 0 && /\s/.test(text[prev]!)) prev--;
      let next = to + 1;
      while (next < text.length && /\s/.test(text[next]!)) next++;
      if ((text[prev] === "{" || text[prev] === "," || text[prev] === "[") && text[next] === ":") return;
      if (text[prev] === "[" && text[next] === "]") {
        let after = next + 1;
        while (after < text.length && /\s/.test(text[after]!)) after++;
        if (text[after] === ":") return;
      }
    }
    for (let k = from; k < to; k++) if (chars[k] !== "\n") chars[k] = " ";
  };
  const stack: Array<{ kind: "template"; partStart: number } | { kind: "expr"; depth: number }> = [];
  const tracker = createTruffleRegexTracker();
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    const top = stack[stack.length - 1];
    if (top?.kind === "template") {
      if (ch === "\\") { i++; continue; }
      if (ch === "`") { maskSpan(top.partStart, i); stack.pop(); tracker.push("`"); continue; }
      if (ch === "$" && text[i + 1] === "{") {
        maskSpan(top.partStart, i);
        stack.push({ kind: "expr", depth: 1 });
        tracker.push("${");
        i++;
        continue;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      let j = i + 1;
      while (j < text.length && text[j] !== ch && text[j] !== "\n") {
        if (text[j] === "\\") j++;
        j++;
      }
      maskSpan(i + 1, j);
      tracker.push(ch + ch);
      i = j;
      continue;
    }
    if (ch === "`") { stack.push({ kind: "template", partStart: i + 1 }); tracker.push("`"); continue; }
    if (ch === "{" && top?.kind === "expr") { top.depth++; tracker.push(ch); continue; }
    if (ch === "}" && top?.kind === "expr") {
      top.depth--;
      tracker.push(ch);
      if (top.depth === 0) {
        stack.pop();
        const tpl = stack[stack.length - 1];
        if (tpl?.kind === "template") tpl.partStart = i + 1;
      }
      continue;
    }
    if (ch === "/" && tracker.allowed()) {
      let inClass = false;
      let j = i + 1;
      for (; j < text.length && text[j] !== "\n"; j++) {
        const c = text[j]!;
        if (c === "\\") { j++; continue; }
        if (c === "[") inClass = true;
        else if (c === "]") inClass = false;
        else if (c === "/" && !inClass) break;
      }
      maskSpan(i + 1, j);
      tracker.push("//");
      i = j;
      continue;
    }
    tracker.push(ch);
  }
  return chars.join("");
}

function insideRootReal(root: string, rel: string): boolean {
  try {
    const rootReal = fs.realpathSync(root);
    const real = fs.realpathSync(path.join(root, rel));
    return real === rootReal || real.startsWith(rootReal.endsWith(path.sep) ? rootReal : `${rootReal}${path.sep}`);
  } catch {
    return false;
  }
}

function parseTruffleContractsDir(root: string): string | undefined {
  const configName = ["truffle-config.js", "truffle-config.cjs", "truffle-config.ts", "truffle.js"]
    .find((name) => fs.existsSync(path.join(root, name)));
  if (!configName || !insideRootReal(root, configName)) return undefined;
  const defaultContracts = (): string | undefined => insideRootReal(root, "contracts") ? "contracts" : undefined;
  let text: string;
  try {
    if (fs.statSync(path.join(root, configName)).size > 1048576) return defaultContracts();
    text = stripTruffleComments(fs.readFileSync(path.join(root, configName), "utf8"));
  } catch {
    return undefined;
  }
  const masked = maskTruffleStrings(text);
  const valueContinuesIn = (rest: string): boolean =>
    /^\s*(?:\+|&&|\|\||\?\?|\?\.|\?|===?|!==?|<=?|>=?|<<|>>>?|[-*/%&|^]|\.|\[|`|\binstanceof\b|\bin\b)/.test(rest);
  const valueContinues = (at: number): boolean => valueContinuesIn(text.slice(at));
  const decodeEscapes = (value: string): string => value.replace(/\\(u\{[0-9a-fA-F]+\}|u[0-9a-fA-F]{4}|x[0-9a-fA-F]{2}|[\s\S])/g, (_m, esc: string) => {
    if (esc.startsWith("u{")) {
      const code = parseInt(esc.slice(2, -1), 16);
      return code <= 0x10ffff ? String.fromCodePoint(code) : _m;
    }
    if (esc.startsWith("u") || esc.startsWith("x")) return String.fromCharCode(parseInt(esc.slice(1), 16));
    return esc === "n" ? "\n" : esc === "t" ? "\t" : esc === "r" ? "\r" : esc === "0" ? "\0" : esc;
  });
  const objectSpanAt = (open: number): { start: number; end: number } | undefined => {
    let depth = 0;
    for (let i = open; i < masked.length; i++) {
      if (masked[i] === "{") depth++;
      else if (masked[i] === "}" && --depth === 0) return { start: open, end: i };
    }
    return undefined;
  };
  const braceDepths = new Int32Array(masked.length + 1);
  const parenDepths = new Int32Array(masked.length + 1);
  const bracketDepths = new Int32Array(masked.length + 1);
  for (let i = 0; i < masked.length; i++) {
    const ch = masked[i]!;
    braceDepths[i + 1] = braceDepths[i]! + (ch === "{" ? 1 : ch === "}" ? -1 : 0);
    parenDepths[i + 1] = parenDepths[i]! + (ch === "(" ? 1 : ch === ")" ? -1 : 0);
    bracketDepths[i + 1] = bracketDepths[i]! + (ch === "[" ? 1 : ch === "]" ? -1 : 0);
  }
  const braceDepthAt = (index: number): number => braceDepths[index]!;
  const topLevelAssignBetween = (from: number, to: number): boolean =>
    [...masked.slice(from, to).matchAll(/(?<![\w$.])contracts_directory\s*=(?!=)/g)]
      .some((m) => braceDepthAt(from + m.index) === 0);
  const exportedObjectSpan = (from: number): { start: number; end: number } | undefined => {
    let i = from;
    while (i < masked.length && /\s/.test(masked[i]!)) i++;
    if (masked[i] === "{") return objectSpanAt(i);
    const ident = /^[A-Za-z_$][\w$]*/.exec(masked.slice(i))?.[0];
    if (!ident || ["function", "class"].includes(ident)) return undefined;
    const decl = new RegExp(
      `(?:\\b(?:const|let|var)\\s+|(?<![\\w$.]))${ident.replace(/[$]/g, "\\$")}(?:\\s*:\\s*[^=;\\n]+?)?\\s*=(?!=)\\s*\\{`, "g");
    let span: { start: number; end: number } | undefined;
    let spanAt = -1;
    for (const m of masked.matchAll(decl)) {
      if (m.index >= i) break;
      if (braceDepthAt(m.index) !== 0) continue;
      const found = objectSpanAt(m.index + m[0].length - 1);
      if (found) { span = found; spanAt = m.index; }
    }
    if (span) {
      const rebind = new RegExp(`(?<![\\w$.])${ident.replace(/[$]/g, "\\$")}\\s*=(?!=)`, "g");
      const rebindObject = new RegExp(`(?<![\\w$.])${ident.replace(/[$]/g, "\\$")}(?:\\s*:\\s*[^=;\\n]+?)?\\s*=(?!=)\\s*\\{`, "y");
      for (const m of masked.matchAll(rebind)) {
        rebindObject.lastIndex = m.index;
        if (m.index > spanAt && m.index < i && braceDepthAt(m.index) === 0 && !rebindObject.exec(masked)) return undefined;
      }
    }
    return span;
  };
  const inArrowExpr = (index: number): boolean => {
    const boundary = masked.lastIndexOf(";", index - 1);
    const segment = masked.slice(boundary + 1, index);
    const arrowAt = segment.lastIndexOf("=>");
    if (arrowAt < 0) return false;
    const afterArrow = segment.slice(arrowAt + 2);
    const newlineAt = afterArrow.indexOf("\n");
    return newlineAt < 0 || afterArrow.slice(0, newlineAt).trim() === "";
  };
  const exportMatches = [...masked.matchAll(
    /\bmodule\s*\.\s*exports\s*=(?!=)|\bexport\s+default\b|\bexport\s*=(?!=)/g)]
    .filter((m) => braceDepthAt(m.index) === 0 && !inArrowExpr(m.index));
  const lastExport = exportMatches[exportMatches.length - 1];
  const rebindMatches = [...masked.matchAll(
    /\bmodule\s*\.\s*exports\s*=(?!=)|(?<![\w$.])exports\s*=(?!=)/g)]
    .filter((m) => braceDepthAt(m.index) === 0 && !inArrowExpr(m.index));
  const assignMatches = [...masked.matchAll(
    /(\bmodule\s*\.\s*exports|(?<![\w$.])exports)\s*\.\s*contracts_directory\s*=(?!=)/g)]
    .filter((m) => braceDepthAt(m.index) === 0 && !inArrowExpr(m.index))
    .filter((m) => m[1]!.includes("module") || !rebindMatches.some((r) => r.index < m.index));
  const assignMatch = assignMatches[assignMatches.length - 1];
  let useAssign = assignMatch && (!lastExport || assignMatch.index > lastExport.index);
  let keyMatch: RegExpMatchArray | undefined;
  let aliasMatch: RegExpMatchArray | undefined;
  let aliasIndex: number | undefined;
  let exportedAlias: string | undefined;
  let aliasReboundAt = Number.POSITIVE_INFINITY;
  let shorthandValue: string | undefined;
  let shorthandRefused = false;
  let spreadRefused = false;
  if (!useAssign && lastExport) {
    const span = exportedObjectSpan(lastExport.index + lastExport[0].length);
    if (span) {
      const depthAt = (index: number): number => braceDepthAt(index) - braceDepthAt(span.start);
      const topLevelSlotAt = (index: number): boolean => {
        if (depthAt(index) !== 1 || parenDepths[index] !== parenDepths[span.start] || bracketDepths[index] !== bracketDepths[span.start]) return false;
        let prev = index - 1;
        while (prev > span.start && /\s/.test(masked[prev]!)) prev--;
        return masked[prev] === "{" || masked[prev] === ",";
      };
      let chosenAt = -1;
      for (const m of masked.matchAll(/(?:\[\s*["'`])?\bcontracts_directory["'`]?(?:\s*\])?\s*:/g)) {
        if (m.index <= span.start) continue;
        if (m.index >= span.end) break;
        let prev = m.index - 1;
        while (prev > span.start && /\s/.test(masked[prev]!)) prev--;
        const inSlot = masked[prev] === "{" || masked[prev] === "," || masked[prev] === '"' || masked[prev] === "'" || masked[prev] === "`";
        if (depthAt(m.index) === 1 && inSlot) { keyMatch = m; chosenAt = m.index; shorthandValue = undefined; }
      }
      for (const m of masked.matchAll(/\bget\s+(?:["'`])?contracts_directory["'`]?\s*\(\s*\)\s*\{\s*return\s+/g)) {
        if (m.index <= span.start || m.index >= span.end || m.index < chosenAt) continue;
        if (depthAt(m.index) !== 1 || !topLevelSlotAt(m.index)) continue;
        const lit = /^(["'`])((?:\\.|(?!\1)[^\\])*)\1/.exec(text.slice(m.index + m[0].length));
        if (!lit) {
          shorthandValue = undefined;
          shorthandRefused = false;
          keyMatch = m;
          chosenAt = m.index;
          continue;
        }
        shorthandValue = valueContinues(m.index + m[0].length + lit[0].length) ? undefined : decodeEscapes(lit[2]!);
        shorthandRefused = false;
        keyMatch = m;
        chosenAt = m.index;
      }
      for (const m of masked.matchAll(/\bcontracts_directory\s*(?=[,}])/g)) {
        if (useAssign || m.index <= span.start || m.index >= span.end || m.index < chosenAt) continue;
        if (!topLevelSlotAt(m.index)) continue;
        const decls = [...masked.slice(0, span.start).matchAll(
          /(?:\b(?:const|let|var)\s+)contracts_directory\s*=\s*(?:path\.(?:join|resolve)\(\s*__dirname\s*(?:\s*,\s*(["'`])((?:\\.|(?!\1)[^\\])*)\1)+\s*,?\s*\)|(["'`])((?:\\.|(?!\3)[^\\])*)\3)/g)]
            .filter((d) => braceDepthAt(d.index) === 0);
        const maskedDecl = decls[decls.length - 1];
        const decl = maskedDecl
          ? /^(?:\b(?:const|let|var)\s+)contracts_directory\s*=\s*(?:path\.(join|resolve)\(\s*__dirname\s*((?:\s*,\s*(["'`])((?:\\.|(?!\3)[^\\])*)\3)+)\s*,?\s*\)|(["'`])((?:\\.|(?!\5)[^\\])+)\5)/
            .exec(text.slice(maskedDecl.index))
          : undefined;
        if (!maskedDecl || !decl) {
          shorthandValue = undefined;
          shorthandRefused = false;
          keyMatch = m;
          chosenAt = m.index;
          continue;
        }
        if (valueContinues(maskedDecl.index + decl[0].length) ||
            topLevelAssignBetween(maskedDecl.index + decl[0].length, span.start)) {
          shorthandValue = undefined;
          keyMatch = m;
          chosenAt = m.index;
          continue;
        }
        const declSegments = decl[2]
          ? [...decl[2].matchAll(/(["'`])((?:\\.|(?!\1)[^\\])*)\1/g)].map((segment) => decodeEscapes(segment[2]!))
          : undefined;
        shorthandRefused = decl[1] === "resolve" && !!declSegments?.some((segment) => segment.startsWith("/") || segment.startsWith("\\") || /^[A-Za-z]:[\\/]/.test(segment));
        shorthandValue = declSegments ? declSegments.map((segment) => segment.replace(/^\/+/, "")).filter((segment) => segment !== "").join("/") : decodeEscapes(decl[6]!);
        keyMatch = m;
        chosenAt = m.index;
      }
      const aliasIdent = /^\s*([A-Za-z_$][\w$]*)\s*(?:;|$)/m.exec(masked.slice(lastExport.index + lastExport[0].length))?.[1];
      if (aliasIdent && !["function", "class"].includes(aliasIdent)) {
        exportedAlias = aliasIdent;
        const aliasRe = new RegExp(`(?<![\\w$.])${aliasIdent.replace(/[$]/g, "\\$")}\\s*\\.\\s*contracts_directory\\s*=(?!=)`, "g");
        const rebindRe = new RegExp(`(?<![\\w$.])${aliasIdent.replace(/[$]/g, "\\$")}\\s*=(?!=)`, "g");
        let reboundAt = Number.POSITIVE_INFINITY;
        for (const m of masked.matchAll(rebindRe)) {
          if (m.index > span.end && braceDepthAt(m.index) === 0) { reboundAt = m.index; break; }
        }
        aliasReboundAt = reboundAt;
        for (const m of masked.matchAll(aliasRe)) {
          if (m.index <= span.start || m.index > reboundAt || braceDepthAt(m.index) !== 0) continue;
          keyMatch = m;
          aliasMatch = m;
          aliasIndex = m.index;
          shorthandValue = undefined;
          shorthandRefused = false;
          useAssign = true;
        }
      }
      for (const m of masked.matchAll(/\.\.\./g)) {
        if (aliasIndex !== undefined && aliasIndex > span.end) break;
        if (m.index <= span.start || m.index >= span.end || m.index < chosenAt) continue;
        if (depthAt(m.index) !== 1 || !topLevelSlotAt(m.index)) continue;
        const spreadRest = masked.slice(m.index + 3);
        const identMatch = /^\s*([A-Za-z_$][\w$]*)/.exec(spreadRest);
        if (!identMatch || identMatch[1] === "require") { spreadRefused = true; continue; }
        const ident = identMatch[1]!.replace(/[$]/g, "\\$");
        const decl = new RegExp(
          `(?:\\b(?:const|let|var)\\s+|(?<![\\w$.]))${ident}(?:\\s*:\\s*[^=;\\n]+?)?\\s*=(?!=)\\s*\\{`, "g");
        let baseSpan: { start: number; end: number } | undefined;
        for (const d of masked.matchAll(decl)) {
          if (d.index >= span.start) break;
          if (braceDepthAt(d.index) !== 0) continue;
          baseSpan = objectSpanAt(d.index + d[0].length - 1) ?? baseSpan;
        }
        if (!baseSpan) { spreadRefused = true; continue; }
        let baseKeyAt = -1;
        const baseDepthAt = (index: number): number => braceDepthAt(index) - braceDepthAt(baseSpan.start);
        const baseSlotAt = (index: number): boolean => {
          if (baseDepthAt(index) !== 1) return false;
          let prev = index - 1;
          while (prev > baseSpan.start && /\s/.test(masked[prev]!)) prev--;
          return masked[prev] === "{" || masked[prev] === ",";
        };
        for (const km of masked.matchAll(/(?:\[\s*["'`])?\bcontracts_directory["'`]?(?:\s*\])?\s*:/g)) {
          if (km.index <= baseSpan.start) continue;
          if (km.index >= baseSpan.end) break;
          if (baseDepthAt(km.index) === 1) { keyMatch = km; chosenAt = m.index; baseKeyAt = km.index; shorthandValue = undefined; }
        }
        for (const gm of masked.matchAll(/\bget\s+(?:["'`])?contracts_directory["'`]?\s*\(\s*\)\s*\{\s*return\s+/g)) {
          if (gm.index <= baseSpan.start || gm.index >= baseSpan.end || gm.index < baseKeyAt) continue;
          if (!baseSlotAt(gm.index)) continue;
          const lit = /^(["'`])((?:\\.|(?!\1)[^\\])*)\1/.exec(text.slice(gm.index + gm[0].length));
          shorthandValue = lit && !valueContinues(gm.index + gm[0].length + lit[0].length)
            ? decodeEscapes(lit[2]!) : undefined;
          keyMatch = gm; chosenAt = m.index; baseKeyAt = gm.index;
        }
        for (const sm of masked.matchAll(/\bcontracts_directory\s*(?=[,}])/g)) {
          if (sm.index <= baseSpan.start || sm.index >= baseSpan.end || sm.index < baseKeyAt) continue;
          if (!baseSlotAt(sm.index)) continue;
          const decls = [...masked.slice(0, baseSpan.start).matchAll(
            /(?:\b(?:const|let|var)\s+)contracts_directory\s*=\s*(?:path\.(?:join|resolve)\(\s*__dirname\s*(?:\s*,\s*(["'`])((?:\\.|(?!\1)[^\\])*)\1)+\s*,?\s*\)|(["'`])((?:\\.|(?!\3)[^\\])*)\3)/g)]
              .filter((d) => braceDepthAt(d.index) === 0);
          const maskedDecl = decls[decls.length - 1];
          const decl = maskedDecl
            ? /^(?:\b(?:const|let|var)\s+)contracts_directory\s*=\s*(?:path\.(join|resolve)\(\s*__dirname\s*((?:\s*,\s*(["'`])((?:\\.|(?!\3)[^\\])*)\3)+)\s*,?\s*\)|(["'`])((?:\\.|(?!\5)[^\\])+)\5)/
              .exec(text.slice(maskedDecl.index))
            : undefined;
          if (!maskedDecl || !decl ||
              valueContinues(maskedDecl.index + decl[0].length) ||
              topLevelAssignBetween(maskedDecl.index + decl[0].length, baseSpan.start)) {
            shorthandValue = undefined;
          } else {
            const declSegments = decl[2]
              ? [...decl[2].matchAll(/(["'`])((?:\\.|(?!\1)[^\\])*)\1/g)].map((segment) => decodeEscapes(segment[2]!))
              : undefined;
            shorthandRefused = decl[1] === "resolve" && !!declSegments?.some((segment) => segment.startsWith("/") || segment.startsWith("\\") || /^[A-Za-z]:[\\/]/.test(segment));
            shorthandValue = declSegments ? declSegments.map((segment) => segment.replace(/^\/+/, "")).filter((segment) => segment !== "").join("/") : decodeEscapes(decl[6]!);
          }
          keyMatch = sm; chosenAt = m.index; baseKeyAt = sm.index;
        }
      }
    }
  }
  if (!keyMatch && !useAssign) return defaultContracts();
  const chosen = aliasMatch && aliasIndex !== undefined && (!assignMatch || aliasIndex > assignMatch.index) ? aliasMatch : useAssign ? assignMatch : keyMatch!;
  const deleteRes = [
    /\bdelete\s*\(?\s*module\s*\.\s*exports\s*\.\s*contracts_directory(?![\w$])/g,
    /\bdelete\s*\(?\s*exports\s*\.\s*contracts_directory(?![\w$])/g,
    ...(exportedAlias ? [new RegExp(`\\bdelete\\s*\\(?\\s*${exportedAlias.replace(/[$]/g, "\\$")}\\s*\\.\\s*contracts_directory(?![\\w$])`, "g")] : []),
  ];
  for (let d = 0; d < deleteRes.length; d++) {
    for (const m of masked.matchAll(deleteRes[d]!)) {
      if (m.index <= chosen.index || braceDepthAt(m.index) !== 0) continue;
      if (d === 1 && rebindMatches.some((r) => r.index < m.index)) continue;
      if (d === 2 && m.index > aliasReboundAt) continue;
      return defaultContracts();
    }
  }
  const rest = text.slice(chosen.index);
  const joinMatch = useAssign
    ? /^(?:\bmodule\s*\.\s*exports|exports|[A-Za-z_$][\w$]*)\s*\.\s*contracts_directory\s*=\s*path\.(join|resolve)\(\s*__dirname\s*((?:\s*,\s*(["'`])((?:\\.|(?!\3)[^\\])*)\3)+)\s*,?\s*\)/.exec(rest)
    : shorthandValue !== undefined ? undefined
    : /^(?:\[\s*["'`])?\bcontracts_directory["`']?(?:\s*\])?\s*:\s*path\.(join|resolve)\(\s*__dirname\s*((?:\s*,\s*(["'`])((?:\\.|(?!\3)[^\\])*)\3)+)\s*,?\s*\)/.exec(rest);
  const match = joinMatch ? undefined : useAssign
    ? /^(?:\bmodule\s*\.\s*exports|exports|[A-Za-z_$][\w$]*)\s*\.\s*contracts_directory\s*=\s*(["'`])((?:\\.|(?!\1)[^\\])+)\1/.exec(rest)
    : /^(?:\[\s*["'`])?\bcontracts_directory["'`]?(?:\s*\])?\s*:\s*(["'`])((?:\\.|(?!\1)[^\\])+)\1/.exec(rest);
  if (!joinMatch && !match && shorthandValue === undefined) {
    const valueRest = /^(?:(?:\bmodule\s*\.\s*exports|exports|[A-Za-z_$][\w$]*)\s*\.\s*contracts_directory\s*=|(?:\[\s*["'`])?\bcontracts_directory["'`]?(?:\s*\])?\s*:)\s*/.exec(rest);
    const expr = valueRest ? rest.slice(valueRest[0].length) : "";
    const segmentsOf = (args: string): string[] => [...args.matchAll(/(["'`])((?:\\.|(?!\1)[^\\])*)\1/g)].map((segment) => decodeEscapes(segment[2]!));
    const joinCall = /^(?:require\(\s*(["'])(?:node:)?path\1\s*\)\s*\.\s*(join|resolve)|([A-Za-z_$][\w$]*))\s*\(\s*__dirname\s*((?:\s*,\s*(["'`])((?:\\.|(?!\5)[^\\])*)\5)+)\s*,?\s*\)/.exec(expr);
    if (joinCall && joinCall[2] && !valueContinuesIn(expr.slice(joinCall[0].length))) {
      const segs = segmentsOf(joinCall[4]!);
      shorthandRefused = joinCall[2] === "resolve" && segs.some((segment) => segment.startsWith("/") || segment.startsWith("\\") || /^[A-Za-z]:[\\/]/.test(segment));
      shorthandValue = segs.map((segment) => segment.replace(/^\/+/, "")).filter((segment) => segment !== "").join("/");
    } else if (joinCall && joinCall[3] !== undefined) {
      const ident = joinCall[3]!;
      let fn: string | undefined;
      for (const d of text.slice(0, chosen.index).matchAll(/\b(?:const|let|var)\s*\{([^}]*)\}\s*=\s*require\(\s*(["'])(?:node:)?path\2\s*\)/g)) {
        if (!/^\s*(?:const|let|var)\b/.test(masked.slice(d.index, d.index + 10))) continue;
        for (const part of d[1]!.split(",")) {
          const pair = /^\s*(join|resolve)(?:\s*:\s*([A-Za-z_$][\w$]*))?\s*$/.exec(part);
          if (pair && (pair[2] ?? pair[1]) === ident) fn = pair[1];
        }
      }
      const rebind = new RegExp(`(?<![\\w$.])${ident.replace(/[$]/g, "\\$")}\\s*=(?!=)`);
      if (fn && !rebind.test(masked.slice(0, chosen.index)) && !valueContinuesIn(expr.slice(joinCall[0].length))) {
        const segs = segmentsOf(joinCall[4]!);
        shorthandRefused = fn === "resolve" && segs.some((segment) => segment.startsWith("/") || segment.startsWith("\\") || /^[A-Za-z]:[\\/]/.test(segment));
        shorthandValue = segs.map((segment) => segment.replace(/^\/+/, "")).filter((segment) => segment !== "").join("/");
      }
    } else {
      const identMatch = /^([A-Za-z_$][\w$]*)\s*(?=[,}\n;]|$)/.exec(expr);
      if (identMatch && !["true", "false", "null", "undefined"].includes(identMatch[1]!)) {
        const ident = identMatch[1]!.replace(/[$]/g, "\\$");
        const decls = [...masked.slice(0, chosen.index).matchAll(new RegExp(
          `(?:\\b(?:const|let|var)\\s+)${ident}\\s*=\\s*(?:path\\.(?:join|resolve)\\(\\s*__dirname\\s*(?:\\s*,\\s*(["'\`])((?:\\\\.|(?!\\1)[^\\\\])*)\\1)+\\s*,?\\s*\\)|(["'\`])((?:\\\\.|(?!\\3)[^\\\\])*)\\3)`, "g"))]
            .filter((d) => braceDepthAt(d.index) === 0);
        const maskedDecl = decls[decls.length - 1];
        if (maskedDecl) {
          const decl = new RegExp(`^(?:\\b(?:const|let|var)\\s+)${ident}\\s*=\\s*(?:path\\.(join|resolve)\\(\\s*__dirname\\s*((?:\\s*,\\s*(["'\`])((?:\\\\.|(?!\\3)[^\\\\])*)\\3)+)\\s*,?\\s*\\)|(["'\`])((?:\\\\.|(?!\\5)[^\\\\])+)\\5)`)
            .exec(text.slice(maskedDecl.index));
          if (decl && !valueContinues(maskedDecl.index + decl[0].length) &&
              !new RegExp(`(?<![\\w$.])${ident}\\s*=(?!=)`).test(masked.slice(maskedDecl.index + decl[0].length, chosen.index))) {
            const segs = decl[2] ? segmentsOf(decl[2]) : undefined;
            shorthandRefused = decl[1] === "resolve" && !!segs?.some((segment) => segment.startsWith("/") || segment.startsWith("\\") || /^[A-Za-z]:[\\/]/.test(segment));
            shorthandValue = segs ? segs.map((segment) => segment.replace(/^\/+/, "")).filter((segment) => segment !== "").join("/") : decodeEscapes(decl[6]!);
          }
        }
      }
    }
  }
  if (shorthandRefused || spreadRefused) return undefined;
  if (!joinMatch && !match && shorthandValue === undefined) return defaultContracts();
  if (joinMatch?.[1] === "resolve" && [...joinMatch[2]!.matchAll(/(["'`])((?:\\.|(?!\1)[^\\])*)\1/g)]
      .some((segment) => { const value = decodeEscapes(segment[2]!); return value.startsWith("/") || value.startsWith("\\") || /^[A-Za-z]:[\\/]/.test(value); })) return undefined;
  const valueEnd = (joinMatch ?? match)?.[0].length ?? 0;
  if (valueContinuesIn(rest.slice(valueEnd))) return defaultContracts();
  const raw = (shorthandValue !== undefined ? shorthandValue : joinMatch
    ? [...joinMatch[2]!.matchAll(/(["'`])((?:\\.|(?!\1)[^\\])*)\1/g)].map((segment) => decodeEscapes(segment[2]!).replace(/^\/+/, "")).filter((segment) => segment !== "").join("/")
    : decodeEscapes(match![2]!)).trim();
  if (raw === "." || raw === "./") return ".";
  if (raw.includes("${")) return defaultContracts();
  if (!raw || raw.startsWith("/") || raw.startsWith("\\") || /^[A-Za-z]:[\\/]/.test(raw)) return undefined;
  const rel = normalizeRelPosix(raw);
  if (!rel || rel.startsWith("/") || rel.split("/").includes("..")) return undefined;
  try {
    const rootReal = fs.realpathSync(root);
    const real = fs.realpathSync(path.join(root, rel));
    if (real !== rootReal && !real.startsWith(rootReal.endsWith(path.sep) ? rootReal : `${rootReal}${path.sep}`)) return undefined;
  } catch { return undefined; }
  return rel;
}

function hasDirectPythonFiles(dirPath: string): boolean {
  try {
    for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
      if (entry.isFile() && entry.name.endsWith(".py")) return true;
    }
  } catch { /* ignore */ }
  return false;
}

function discoverSrcDirs(root: string, ignoreDirs: readonly string[]): string[] {
  const dirs = new Set<string>();
  const candidate = (rel: string): void => {
    const norm = normalizeRelPosix(rel);
    if (!norm || isIgnoredDir(norm, ignoreDirs)) return;
    const full = path.join(root, norm);
    if (fs.statSync(full, { throwIfNoEntry: false })?.isDirectory()) dirs.add(norm);
  };
  const addPolyglotDirCandidates = (baseRel: string): void => {
    const prefix = baseRel ? `${normalizeRelPosix(baseRel)}/` : "";
    const absBase = baseRel ? path.join(root, baseRel) : root;
    if (!fs.statSync(absBase, { throwIfNoEntry: false })?.isDirectory()) return;

    const before = dirs.size;
    if (fs.existsSync(path.join(absBase, "foundry.toml"))) {
      candidate(`${prefix}${parseFoundrySrcDir(absBase)}`);
    } else {
      candidate(`${prefix}src`);
    }
    candidate(`${prefix}Sources`);
    candidate(`${prefix}app/src/main/kotlin`);
    candidate(`${prefix}app/src/main/java`);
    candidate(`${prefix}src/main/kotlin`);
    candidate(`${prefix}src/main/java`);
    candidate(`${prefix}src/main`);

    if (fs.existsSync(path.join(absBase, "pyproject.toml"))) {
      try {
        const pyText = fs.readFileSync(path.join(absBase, "pyproject.toml"), "utf8");
        for (const pkg of [
          ...parseTomlStringArray(pyText, /^\[tool\.hatch\.build\.targets\.wheel\]$/i, "packages"),
          ...parseTomlStringArray(pyText, /^\[tool\.setuptools(?:\.packages(?:\.find)?)?\]$/i, "packages"),
          ...parseTomlStringArray(pyText, /^\[tool\.setuptools\.packages\.find\]$/i, "where"),
        ]) {
          candidate(`${prefix}${pkg}`);
        }
      } catch { /* ignore */ }
      try {
        for (const entry of fs.readdirSync(absBase, { withFileTypes: true })) {
          if (!entry.isDirectory() || SKIP_DIR_NAMES.has(entry.name)) continue;
          if (entry.name === "test" || entry.name === "tests" || entry.name === "spec" || entry.name === "emulators") continue;
          if (fs.existsSync(path.join(absBase, entry.name, "__init__.py"))) {
            candidate(`${prefix}${entry.name}`);
          }
        }
      } catch { /* ignore */ }
    }

    if (dirs.size === before && baseRel && hasDirectPythonFiles(absBase)) {
      candidate(baseRel);
    }
  };

  addPolyglotDirCandidates("");

  try {
    const cfg = loadConfig(root);
    for (const ownerDir of Object.values(cfg.spec.owners)) {
      addPolyglotDirCandidates(ownerDir);
    }
  } catch { /* ignore invalid vibestack.json during audit */ }

  const cargoPath = path.join(root, "Cargo.toml");
  if (fs.existsSync(cargoPath)) {
    try {
      const cargoText = fs.readFileSync(cargoPath, "utf8");
      const members = parseTomlStringArray(cargoText, /^\[workspace\]$/i, "members");
      for (const pat of members) {
        for (const memberDir of expandWorkspacePattern(root, pat)) {
          if (isIgnoredDir(memberDir, ignoreDirs)) continue;
          candidate(`${memberDir}/src`);
        }
      }
    } catch { /* ignore */ }
  }

  for (const gradleMod of parseGradleIncludedModules(root)) {
    candidate(`${gradleMod}/src/main`);
  }

  const truffleContracts = parseTruffleContractsDir(root);
  if (truffleContracts) candidate(truffleContracts);

  const wsDirs = readPnpmWorkspaceDirs(root);
  if (wsDirs) {
    for (const pkgDir of wsDirs) {
      if (!isIgnoredDir(pkgDir, ignoreDirs)) candidate(`${pkgDir}/src`);
    }
  } else {
    for (const group of ["apps", "packages"]) {
      const groupPath = path.join(root, group);
      if (!fs.statSync(groupPath, { throwIfNoEntry: false })?.isDirectory()) continue;
      for (const entry of fs.readdirSync(groupPath, { withFileTypes: true })) {
        if (entry.isDirectory()) candidate(`${group}/${entry.name}/src`);
      }
    }
  }
  return [...dirs].sort();
}

function walkSourceFiles(root: string, relDir: string, ignoreDirs: readonly string[], out: string[]): void {
  const normDir = normalizeRelPosix(relDir);
  if (isIgnoredDir(normDir, ignoreDirs)) return;
  const fullDir = path.resolve(root, normDir);
  if (!fs.existsSync(fullDir)) return;
  for (const entry of fs.readdirSync(fullDir, { withFileTypes: true })) {
    if (SKIP_DIR_NAMES.has(entry.name)) continue;
    const childRel = normalizeRelPosix(path.posix.join(normDir, entry.name));
    if (entry.isDirectory()) {
      if (entry.name === "test" || entry.name === "tests" || entry.name === "__tests__") continue;
      if (isIgnoredDir(childRel, ignoreDirs)) continue;
      walkSourceFiles(root, childRel, ignoreDirs, out);
    } else if (
      entry.isFile() &&
      SOURCE_FILE_RE.test(entry.name) &&
      !entry.name.endsWith(".d.ts") &&
      !SKIP_FIXTURE_FILE_RE.test(entry.name)
    ) {
      out.push(childRel);
    }
  }
}

function isPythonDocstringPrefix(prefixOut: string): boolean {
  const trimmed = prefixOut.trim();
  return trimmed === "" || /^[rRuUbBfF]{1,2}$/.test(trimmed);
}

function stripPythonCommentsPreservingLines(content: string): string[] {
  const rawLines = content.split(/\r?\n/);
  const result: string[] = [];
  let tripleQuote: '"""' | "'''" | undefined;
  let tripleIsDocstring = false;
  let tripleIsRaw = false;

  for (const rawLine of rawLines) {
    let out = "";
    let singleQuote: '"' | "'" | undefined;
    let singleIsRaw = false;
    let escaped = false;

    for (let i = 0; i < rawLine.length; i += 1) {
      const ch = rawLine[i]!;

      if (tripleQuote) {
        if (escaped) {
          escaped = false;
          if (!tripleIsDocstring) out += ch;
          continue;
        }
        if (!tripleIsRaw && ch === "\\") {
          escaped = true;
          if (!tripleIsDocstring) out += ch;
          continue;
        }
        if (rawLine.startsWith(tripleQuote, i)) {
          if (!tripleIsDocstring) out += tripleQuote;
          else out += " ";
          i += 2;
          tripleQuote = undefined;
          tripleIsDocstring = false;
          tripleIsRaw = false;
          continue;
        }
        if (!tripleIsDocstring) out += ch;
        continue;
      }

      if (singleQuote) {
        out += ch;
        if (escaped) {
          escaped = false;
          continue;
        }
        if (!singleIsRaw && ch === "\\") {
          escaped = true;
          continue;
        }
        if (ch === singleQuote) {
          singleQuote = undefined;
          singleIsRaw = false;
        }
        continue;
      }

      if (ch === "#") {
        break;
      }

      if ((ch === '"' || ch === "'") && rawLine.startsWith(ch.repeat(3), i)) {
        const prevSlice = rawLine.slice(Math.max(0, i - 2), i);
        const isRaw = /[rR]$/.test(prevSlice) || /[rR][bBfFuU]$/.test(prevSlice);
        tripleQuote = (ch === '"' ? '"""' : "'''");
        tripleIsDocstring = isPythonDocstringPrefix(out);
        tripleIsRaw = isRaw;
        if (tripleIsDocstring) {
          out = "";
        } else {
          out += tripleQuote;
        }
        i += 2;
        continue;
      }

      if (ch === '"' || ch === "'") {
        const prevSlice = rawLine.slice(Math.max(0, i - 2), i);
        singleIsRaw = /[rR]$/.test(prevSlice) || /[rR][bBfFuU]$/.test(prevSlice);
        singleQuote = ch;
        out += ch;
        continue;
      }

      out += ch;
    }
    result.push(out);
  }
  return result;
}

function matchRustRawStringStart(line: string, idx: number): { hashes: number; quoteIdx: number } | undefined {
  const ch = line[idx];
  if (ch !== "r") return undefined;
  if (idx > 0 && /[A-Za-z0-9_]/.test(line[idx - 1]!)) {
    const prev = line[idx - 1];
    const beforePrev = idx > 1 ? line[idx - 2] : undefined;
    if (!((prev === "b" || prev === "c") && (!beforePrev || !/[A-Za-z0-9_]/.test(beforePrev)))) {
      return undefined;
    }
  }
  let j = idx + 1;
  while (j < line.length && line[j] === "#") j += 1;
  if (line[j] === '"') {
    return { hashes: j - idx - 1, quoteIdx: j };
  }
  return undefined;
}

function matchCharLiteralEnd(line: string, idx: number): number | undefined {
  if (line[idx] !== "'") return undefined;
  const next = line[idx + 1];
  if (!next || next === "'") return undefined;
  if (next === "\\") {
    if (line[idx + 2] === "u" && line[idx + 3] === "{") {
      const closeBrace = line.indexOf("}", idx + 4);
      if (closeBrace > 0 && line[closeBrace + 1] === "'") return closeBrace + 1;
    }
    if (line[idx + 2] === "x" && line[idx + 5] === "'") return idx + 5;
    if (line[idx + 2] && line[idx + 3] === "'") return idx + 3;
    return undefined;
  }
  if (line[idx + 2] === "'") return idx + 2;
  return undefined;
}

function stripNestedCStyleCommentsPreservingLines(content: string, ext: string): string[] {
  const rawLines = content.split(/\r?\n/);
  const result: string[] = [];
  let blockDepth = 0;
  let rustRawHashes: number | undefined;
  let tripleDoubleQuote = false;
  const isRust = ext === ".rs";
  const isSwiftOrKotlin = ext === ".swift" || ext === ".kt";

  for (const rawLine of rawLines) {
    let out = "";
    let inDoubleQuote = false;
    let escaped = false;

    for (let i = 0; i < rawLine.length; i += 1) {
      const ch = rawLine[i]!;
      const next = rawLine[i + 1];

      if (blockDepth > 0) {
        if (ch === "/" && next === "*") {
          blockDepth += 1;
          i += 1;
        } else if (ch === "*" && next === "/") {
          blockDepth -= 1;
          i += 1;
          if (blockDepth === 0) out += " ";
        }
        continue;
      }

      if (rustRawHashes !== undefined) {
        out += ch;
        if (ch === '"') {
          let matched = true;
          for (let h = 0; h < rustRawHashes; h += 1) {
            if (rawLine[i + 1 + h] !== "#") {
              matched = false;
              break;
            }
          }
          if (matched) {
            out += "#".repeat(rustRawHashes);
            i += rustRawHashes;
            rustRawHashes = undefined;
          }
        }
        continue;
      }

      if (tripleDoubleQuote) {
        out += ch;
        if (rawLine.startsWith('"""', i)) {
          out += '""';
          i += 2;
          tripleDoubleQuote = false;
        }
        continue;
      }

      if (inDoubleQuote) {
        out += ch;
        if (escaped) {
          escaped = false;
          continue;
        }
        if (ch === "\\") {
          escaped = true;
          continue;
        }
        if (ch === '"') {
          inDoubleQuote = false;
        }
        continue;
      }

      if (ch === "/" && next === "/") {
        break;
      }
      if (ch === "/" && next === "*") {
        blockDepth += 1;
        i += 1;
        out += " ";
        continue;
      }

      if (isRust && ch === "r") {
        const rawStart = matchRustRawStringStart(rawLine, i);
        if (rawStart) {
          out += rawLine.slice(i, rawStart.quoteIdx + 1);
          i = rawStart.quoteIdx;
          rustRawHashes = rawStart.hashes;
          continue;
        }
      }

      if (isSwiftOrKotlin && rawLine.startsWith('"""', i)) {
        out += '"""';
        i += 2;
        tripleDoubleQuote = true;
        continue;
      }

      if (ch === '"') {
        inDoubleQuote = true;
        out += ch;
        continue;
      }

      if (ch === "'" && (isRust || ext === ".kt")) {
        const end = matchCharLiteralEnd(rawLine, i);
        if (end !== undefined) {
          out += rawLine.slice(i, end + 1);
          i = end;
          continue;
        }
      }

      out += ch;
    }
    result.push(out);
  }
  return result;
}

const REGEX_PRECEDING_KEYWORDS = new Set([
  "return",
  "throw",
  "case",
  "typeof",
  "void",
  "delete",
  "in",
  "instanceof",
  "of",
  "await",
  "yield",
  "else",
  "do",
  "new",
  "export",
  "default",
]);

/** Strip line and block comments (and Python docstrings) while preserving 1-to-1 line numbers. */
export function stripCommentsPreservingLines(content: string, ext = ".ts"): string[] {
  const lowerExt = ext.toLowerCase();
  if (lowerExt === ".py") return stripPythonCommentsPreservingLines(content);
  if (lowerExt === ".rs" || lowerExt === ".swift" || lowerExt === ".kt") {
    return stripNestedCStyleCommentsPreservingLines(content, lowerExt);
  }

  let out = "";
  let state: "code" | "line-comment" | "block-comment" | "single" | "double" | "template" | "regex" = "code";
  let inRegexCharClass = false;
  let braceDepth = 0;
  const templateDepths: number[] = [];
  let canStartRegex = true;

  for (let i = 0; i < content.length; i += 1) {
    const ch = content[i]!;
    const next = content[i + 1];

    if (state === "line-comment") {
      if (ch === "\n") {
        out += "\n";
        state = "code";
      }
      continue;
    }

    if (state === "block-comment") {
      if (ch === "*" && next === "/") {
        out += " ";
        i += 1;
        state = "code";
      } else if (ch === "\n") {
        out += "\n";
      }
      continue;
    }

    if (state === "single" || state === "double" || state === "template") {
      if (ch === "\\" && i + 1 < content.length) {
        if (next === "\r" && content[i + 2] === "\n") {
          out += "\\\n";
          i += 2;
        } else {
          out += ch + next;
          i += 1;
        }
        continue;
      }
      if (state === "template") {
        if (ch === "`") {
          out += ch;
          state = "code";
          canStartRegex = false;
          continue;
        }
        if (ch === "$" && next === "{") {
          out += "${";
          i += 1;
          templateDepths.push(braceDepth);
          braceDepth += 1;
          state = "code";
          canStartRegex = true;
          continue;
        }
      } else {
        const delim = state === "single" ? "'" : '"';
        if (ch === delim) {
          out += ch;
          state = "code";
          canStartRegex = false;
          continue;
        }
        if (ch === "\n") {
          out += "\n";
          state = "code";
          canStartRegex = true;
          continue;
        }
      }
      if (ch !== "\r") out += ch;
      continue;
    }

    if (state === "regex") {
      if (ch === "\\" && i + 1 < content.length && next !== "\n" && next !== "\r") {
        out += ch + next;
        i += 1;
        continue;
      }
      if (ch === "[") {
        inRegexCharClass = true;
        out += ch;
        continue;
      }
      if (ch === "]") {
        inRegexCharClass = false;
        out += ch;
        continue;
      }
      if (ch === "/" && !inRegexCharClass) {
        out += ch;
        state = "code";
        canStartRegex = false;
        continue;
      }
      if (ch === "\n") {
        inRegexCharClass = false;
        out += "\n";
        state = "code";
        canStartRegex = true;
        continue;
      }
      if (ch !== "\r") out += ch;
      continue;
    }

    if (ch === "\r") continue;
    if (ch === "/" && next === "/") {
      state = "line-comment";
      i += 1;
      continue;
    }
    if (ch === "/" && next === "*") {
      state = "block-comment";
      out += " ";
      i += 1;
      continue;
    }
    if (ch === "/" && canStartRegex) {
      state = "regex";
      inRegexCharClass = false;
      out += ch;
      continue;
    }
    if (ch === "'") {
      state = "single";
      out += ch;
      continue;
    }
    if (ch === '"') {
      state = "double";
      out += ch;
      continue;
    }
    if (ch === "`") {
      state = "template";
      out += ch;
      continue;
    }
    if (ch === "{") {
      braceDepth += 1;
      out += ch;
      canStartRegex = true;
      continue;
    }
    if (ch === "}") {
      braceDepth = Math.max(0, braceDepth - 1);
      out += ch;
      if (templateDepths.length > 0 && templateDepths[templateDepths.length - 1] === braceDepth) {
        templateDepths.pop();
        state = "template";
      } else {
        canStartRegex = true;
      }
      continue;
    }
    if (/[A-Za-z_$]/.test(ch)) {
      let end = i + 1;
      while (end < content.length && /[A-Za-z0-9_$]/.test(content[end]!)) end += 1;
      const word = content.slice(i, end);
      out += word;
      i = end - 1;
      canStartRegex = REGEX_PRECEDING_KEYWORDS.has(word);
      continue;
    }
    if (/[0-9]/.test(ch)) {
      let end = i + 1;
      while (end < content.length && /[0-9A-Za-z_.]/.test(content[end]!)) end += 1;
      out += content.slice(i, end);
      i = end - 1;
      canStartRegex = false;
      continue;
    }
    if (/\s/.test(ch)) {
      out += ch;
      continue;
    }
    if (ch === ")" || ch === "]") {
      out += ch;
      canStartRegex = false;
      continue;
    }
    if ((ch === "+" && next === "+") || (ch === "-" && next === "-")) {
      out += ch + next;
      i += 1;
      canStartRegex = false;
      continue;
    }
    out += ch;
    canStartRegex = true;
  }

  return out.split("\n");
}

function entryCoversService(entry: ResolvedEmulatorEntry, service: string, refs: readonly ExternalServiceReference[]): boolean {
  const entrySlug = normalizeServiceSlug(entry.service);
  if (entrySlug === service) return true;
  if (entry.baseUrlEnv) {
    if (inferServiceFromEnv(entry.baseUrlEnv) === service) return true;
    for (const ref of refs) {
      if (ref.kind === "env" && ref.value === entry.baseUrlEnv) return true;
    }
  }
  return false;
}

/**
 * Scan workspace source files across TS/JS/VibeLang/Rust/Python/Solidity/Swift/Kotlin for external URLs,
 * `*_API_KEY`/`*_BASE_URL` env patterns, external SDK imports, and generic HTTP clients,
 * cross-referencing against `emulators/manifest.json` to flag uncovered external services.
 */
export function auditExternalServices(root: string, options?: AuditExternalServicesOptions): ExternalServiceAudit {
  const resolvedRoot = path.resolve(root);
  const manifestPath = options?.manifestPath ?? DEFAULT_MANIFEST_PATH;
  const manifestData = loadManifest(resolvedRoot, manifestPath);
  const resolvedManifest = resolveManifestStatus(resolvedRoot, manifestData, manifestPath);

  const ignoreHosts = [
    ...(manifestData.ignoreHosts ?? []),
    ...(options?.ignoreHosts ?? []).map((h) => h.trim().toLowerCase()).filter(Boolean),
  ];
  const ignoreDirs = [
    ...(manifestData.ignoreDirs ?? []),
    ...(options?.ignoreDirs ?? []).map((d) => normalizeRelPosix(d.trim())).filter(Boolean),
  ];

  const scanDirs = options?.scanDirs ? [...options.scanDirs] : discoverSrcDirs(resolvedRoot, ignoreDirs);
  const rawFiles: string[] = [];
  for (const dir of scanDirs) walkSourceFiles(resolvedRoot, dir, ignoreDirs, rawFiles);
  const files = [...new Set(rawFiles)].sort();

  const byService = new Map<string, ExternalServiceReference[]>();
  const httpClients: ExternalServiceReference[] = [];
  const fileHttpClients = new Map<string, Set<string>>();
  const fileServices = new Map<string, Set<string>>();
  const fileHasBaseUrlEnv = new Set<string>();

  const record = (ref: ExternalServiceReference): void => {
    const list = byService.get(ref.service) ?? [];
    if (!list.some((item) => item.kind === ref.kind && item.value === ref.value && item.file === ref.file && item.line === ref.line)) {
      list.push(ref);
      byService.set(ref.service, list);
    }
    let svcs = fileServices.get(ref.file);
    if (!svcs) {
      svcs = new Set();
      fileServices.set(ref.file, svcs);
    }
    svcs.add(ref.service);
  };

  const recordHttpClient = (client: string, value: string, file: string, line: number): void => {
    if (!httpClients.some((item) => item.service === client && item.file === file && item.line === line)) {
      httpClients.push({ kind: "http-client", service: client, value, file, line });
    }
    let set = fileHttpClients.get(file);
    if (!set) {
      set = new Set();
      fileHttpClients.set(file, set);
    }
    set.add(client);
  };

  for (const relFile of files) {
    const ext = path.extname(relFile).toLowerCase();
    const content = fs.readFileSync(path.join(resolvedRoot, relFile), "utf8");
    const lines = stripCommentsPreservingLines(content, ext);
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i]!;
      if (!line.trim()) continue;
      const lineNo = i + 1;

      if (ext === ".rs") {
        if (line.includes("use ") || line.includes("extern ")) {
          RUST_USE_OR_EXTERN_RE.lastIndex = 0;
          for (const match of line.matchAll(RUST_USE_OR_EXTERN_RE)) {
            const crateName = match[1]!;
            const service = inferServiceFromRustCrate(crateName);
            if (service) record({ kind: "sdk", service, value: crateName, file: relFile, line: lineNo });
            if (RUST_HTTP_CLIENTS.has(crateName)) recordHttpClient(crateName, crateName, relFile, lineNo);
          }
        }
        if (line.includes("::")) {
          RUST_QUALIFIED_HTTP_RE.lastIndex = 0;
          for (const match of line.matchAll(RUST_QUALIFIED_HTTP_RE)) {
            const client = match[1]!;
            recordHttpClient(client, `${client}::`, relFile, lineNo);
          }
        }
      } else if (ext === ".py") {
        const fromMatch = PY_FROM_IMPORT_RE.exec(line);
        if (fromMatch) {
          const modPath = fromMatch[1]!;
          const imported = fromMatch[2]!;
          let service = inferServiceFromPythonModule(modPath);
          if (!service && modPath === "google" && /\bgenai\b/.test(imported)) {
            service = "google-ai";
          }
          if (service) record({ kind: "sdk", service, value: modPath, file: relFile, line: lineNo });
          const pyClient = inferPythonOutboundClient(modPath, imported);
          if (pyClient) recordHttpClient(pyClient, modPath, relFile, lineNo);
        } else {
          const impMatch = PY_IMPORT_RE.exec(line);
          if (impMatch) {
            for (const rawPart of impMatch[1]!.split(",")) {
              const modPath = rawPart.trim().split(/\s+as\s+/i, 1)[0]?.trim();
              if (!modPath) continue;
              const service = inferServiceFromPythonModule(modPath);
              if (service) record({ kind: "sdk", service, value: modPath, file: relFile, line: lineNo });
              const pyClient = inferPythonOutboundClient(modPath);
              if (pyClient) recordHttpClient(pyClient, modPath, relFile, lineNo);
            }
          }
        }
      } else if (ext === ".swift") {
        const swiftMatch = SWIFT_IMPORT_RE.exec(line);
        if (swiftMatch) {
          const mod = swiftMatch[1]!;
          if (Object.hasOwn(SWIFT_SDK_TO_SERVICE, mod)) {
            record({ kind: "sdk", service: SWIFT_SDK_TO_SERVICE[mod]!, value: mod, file: relFile, line: lineNo });
          }
        }
        if (line.includes("URLSession")) {
          SWIFT_HTTP_RE.lastIndex = 0;
          for (const match of line.matchAll(SWIFT_HTTP_RE)) {
            recordHttpClient("URLSession", match[1]!, relFile, lineNo);
          }
        }
      } else if (ext === ".kt") {
        const ktMatch = KOTLIN_IMPORT_RE.exec(line);
        if (ktMatch) {
          const impPath = ktMatch[1]!;
          const service = inferServiceFromKotlinImport(impPath);
          if (service) record({ kind: "sdk", service, value: impPath, file: relFile, line: lineNo });
          const httpClient = inferHttpClientFromKotlinImport(impPath);
          if (httpClient) recordHttpClient(httpClient, impPath, relFile, lineNo);
        }
        if (line.includes("OkHttpClient")) {
          KOTLIN_HTTP_RE.lastIndex = 0;
          for (const match of line.matchAll(KOTLIN_HTTP_RE)) {
            recordHttpClient("okhttp3", match[1]!, relFile, lineNo);
          }
        }
      } else if (line.includes("from") || line.includes("import") || line.includes("require")) {
        IMPORT_SPECIFIER_RE.lastIndex = 0;
        for (const match of line.matchAll(IMPORT_SPECIFIER_RE)) {
          const specifier = match[1]!;
          const service = inferServiceFromSdk(specifier);
          if (service) {
            record({ kind: "sdk", service, value: specifier, file: relFile, line: lineNo });
          }
        }
      }

      if (line.includes("://")) {
        URL_LITERAL_RE.lastIndex = 0;
        for (const match of line.matchAll(URL_LITERAL_RE)) {
          const rawUrl = match[1]!;
          const schemeEnd = rawUrl.indexOf("://");
          const authority = schemeEnd >= 0 ? rawUrl.slice(schemeEnd + 3).split(/[/?#]/, 1)[0] ?? "" : "";
          if (!authority || /[{}$\\]/.test(authority)) continue;
          try {
            const parsed = new URL(rawUrl.replace(/\$\{[^}]+\}|\{[^}]*\}/g, "placeholder"));
            const service = inferServiceFromHost(parsed.hostname, parsed.pathname, ignoreHosts);
            if (service) {
              record({ kind: "url", service, value: rawUrl, file: relFile, line: lineNo });
            }
          } catch {
            // Skip invalid URL literals
          }
        }
      }

      if (line.includes("_")) {
        ENV_PATTERN_RE.lastIndex = 0;
        for (const match of line.matchAll(ENV_PATTERN_RE)) {
          const envName = match[1]!;
          if (BASE_URL_ENV_RE.test(envName)) fileHasBaseUrlEnv.add(relFile);
          const service = inferServiceFromEnv(envName);
          if (service && service !== "app" && service !== "vite" && service !== "public" && service !== "node") {
            record({ kind: "env", service, value: envName, file: relFile, line: lineNo });
          }
        }
      }
    }
  }

  const services: AuditedExternalService[] = [];
  for (const service of [...byService.keys()].sort()) {
    const references = byService.get(service)!;
    const manifestEntry = resolvedManifest.entries.find((entry) => entryCoversService(entry, service, references));
    services.push({
      service,
      covered: manifestEntry !== undefined,
      ...(manifestEntry ? { manifestEntry } : {}),
      references,
    });
  }

  const covered = services.filter((s) => s.covered);
  const uncovered = services.filter((s) => !s.covered);
  const coveredServiceSet = new Set(covered.map((s) => s.service));

  const warnings: string[] = [];
  for (const [relFile, clients] of [...fileHttpClients.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    if (fileHasBaseUrlEnv.has(relFile)) continue;
    const referencedServices = fileServices.get(relFile);
    const hasCoveredService = referencedServices
      ? [...referencedServices].some((svc) => coveredServiceSet.has(svc))
      : false;
    if (hasCoveredService) continue;
    warnings.push(
      `${relFile}: imports generic HTTP client (${[...clients].sort().join(", ")}) without a *_BASE_URL env override or covered emulator manifest entry; ensure outbound calls route through emulators/manifest.json.`,
    );
  }

  return {
    ok: uncovered.length === 0,
    root: resolvedRoot,
    scannedFiles: files.length,
    manifest: resolvedManifest,
    services,
    covered,
    uncovered,
    httpClients,
    warnings,
  };
}

// ---------------------------------------------------------------------------
// 3. Interop adapter for `vercel-labs/emulate` (`emulate` / `@emulators/core`)
// ---------------------------------------------------------------------------

/** Minimal Fetch-compatible handler interface matching `@emulators/core` and Web Fetch emulators. */
export interface FetchEmulatorLike {
  readonly name?: string;
  fetch(request: Request): Response | Promise<Response>;
  reset?(): void | Promise<void>;
  snapshot?(): unknown | Promise<unknown>;
  restore?(snapshot: unknown): void | Promise<void>;
}

/** Function or object accepted by {@link wrapEmulateService}. */
export type EmulateServiceInput = ((request: Request) => Response | Promise<Response>) | FetchEmulatorLike;

/** Options for {@link wrapEmulateService}. */
export interface WrapEmulateServiceOptions {
  readonly service: string;
  readonly target: EmulateServiceInput;
  readonly options?: EmulatorOptions;
}

/** Running Vibestack-wrapped server over an external Fetch/`vercel-labs/emulate` handler. */
export interface WrappedEmulateService extends RunningEmulator<{ readonly service: string; readonly requests: number }> {
  readonly service: string;
}

function toFetchHandler(target: EmulateServiceInput): FetchEmulatorLike {
  if (typeof target === "function") {
    return { fetch: target };
  }
  return target;
}

async function writeFetchResponse(fetchRes: Response, outgoing: ServerResponse): Promise<void> {
  if (outgoing.writableEnded || outgoing.destroyed) return;
  const headers: Record<string, string | string[]> = { ...CORS_HEADERS };
  const setCookies = typeof fetchRes.headers.getSetCookie === "function" ? fetchRes.headers.getSetCookie() : [];
  fetchRes.headers.forEach((value, key) => {
    const lower = key.toLowerCase();
    if (lower === "transfer-encoding" || lower === "set-cookie") return;
    headers[lower] = value;
  });
  if (setCookies.length > 0) {
    headers["set-cookie"] = setCookies;
  }

  if (fetchRes.status === 204 || fetchRes.status === 304 || fetchRes.body === null) {
    outgoing.writeHead(fetchRes.status, headers);
    outgoing.end();
    return;
  }

  outgoing.writeHead(fetchRes.status, headers);
  outgoing.flushHeaders();
  const reader = fetchRes.body.getReader();
  const onClose = (): void => {
    void reader.cancel().catch(() => undefined);
  };
  outgoing.once("close", onClose);
  try {
    while (!outgoing.writableEnded && !outgoing.destroyed) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value && value.byteLength > 0) {
        const canContinue = outgoing.write(Buffer.from(value.buffer, value.byteOffset, value.byteLength));
        if (!canContinue && !outgoing.writableEnded && !outgoing.destroyed) {
          await new Promise<void>((resolve) => {
            const doneWait = (): void => {
              outgoing.off("drain", doneWait);
              outgoing.off("close", doneWait);
              outgoing.off("error", doneWait);
              resolve();
            };
            outgoing.once("drain", doneWait);
            outgoing.once("close", doneWait);
            outgoing.once("error", doneWait);
          });
        }
      }
    }
  } finally {
    outgoing.off("close", onClose);
    if (!outgoing.writableEnded && !outgoing.destroyed) {
      outgoing.end();
    }
  }
}

function toWebRequest(parsed: ParsedRequest, origin: string): Request {
  const effectiveOrigin = parsed.headers.host ? `http://${parsed.headers.host}` : origin;
  const url = new URL(parsed.url.pathname + parsed.url.search, effectiveOrigin);
  const headers = new Headers();
  for (const [k, v] of Object.entries(parsed.headers)) {
    if (k === "host" || k === "content-length") continue;
    headers.set(k, v);
  }
  headers.set("x-vibestack-namespace", parsed.namespace);
  const hasBody = parsed.method !== "GET" && parsed.method !== "HEAD" && parsed.rawBytes.byteLength > 0;
  return new Request(url.toString(), {
    method: parsed.method,
    headers,
    ...(hasBody ? { body: new Uint8Array(parsed.rawBytes) } : {}),
  });
}

/**
 * Wrap a `vercel-labs/emulate` (`@emulators/core`) or standard Web Fetch emulator handler inside
 * Vibestack's loopback HTTP server, adding `/__control/*`, `FaultArmory`, `RequestLog`, and namespace headers.
 */
export async function wrapEmulateService(config: WrapEmulateServiceOptions): Promise<WrappedEmulateService> {
  const handler = toFetchHandler(config.target);
  const serviceName = config.service || handler.name || "emulate-service";
  let boundOrigin = `http://${config.options?.host ?? "127.0.0.1"}:${config.options?.port ?? 0}`;

  const running = await createEmulatorServer<{ readonly service: string; readonly requests: number }>({
    options: config.options,
    createInitial: () => ({ service: serviceName, requests: 0 }),
    onReset: async () => {
      if (handler.reset) await handler.reset();
    },
    onRequest: async (req, res, ctx) => {
      const current = ctx.getState();
      ctx.setState({ service: current.service, requests: current.requests + 1 });
      const webReq = toWebRequest(req, boundOrigin);
      const webRes = await handler.fetch(webReq);
      await writeFetchResponse(webRes, res);
    },
  });
  boundOrigin = running.origin;

  return {
    ...running,
    service: serviceName,
  };
}
