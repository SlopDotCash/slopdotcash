import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { TargetLang } from "../config.ts";
import { formatStamp, onPath } from "../run.ts";

export function sameEntries(a: readonly [string, string][], b: readonly [string, string][]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i][0] !== b[i][0] || a[i][1] !== b[i][1]) return false;
  return true;
}

export const POLYGLOT_TARGET_MANIFESTS: Readonly<Partial<Record<TargetLang, readonly string[]>>> = {
  rust: ["Cargo.toml"],
  python: ["pyproject.toml"],
  solidity: ["foundry.toml", "remappings.txt"],
  solana: ["Anchor.toml", "Cargo.toml", "codama.json"],
  swift: ["Package.swift"],
  kotlin: ["build.gradle.kts", "build.gradle", "settings.gradle.kts", "settings.gradle"],
};

const RUST_SKIP = new Set(["target", ".git", "node_modules", ".spec-cache", ".turbo"]);
const PYTHON_SKIP = new Set([".venv", "venv", "__pycache__", ".pytest_cache", ".ruff_cache", ".mypy_cache", "dist", "build", ".git", "node_modules"]);
const PYTHON_ROOT_FILES = ["pyproject.toml", "uv.lock", "poetry.lock", "requirements.txt", "pyrightconfig.json", "ruff.toml", ".ruff.toml"] as const;
const SOLIDITY_SKIP = new Set(["out", "cache", "broadcast", "lib", ".git", "node_modules", ".spec-cache", ".turbo"]);
const SOLANA_SKIP = new Set(["target", ".anchor", "test-ledger", ".git", "node_modules", ".spec-cache", ".turbo"]);
const SWIFT_SKIP = new Set([".build", ".swiftpm", "DerivedData", ".git", "node_modules"]);
const KOTLIN_SKIP = new Set([".gradle", "build", ".git", "node_modules"]);

const SOLIDITY_BINS = ["forge", "anvil", "halmos", "kontrol", "slither", "aderyn"] as const;
const SOLANA_BINS = ["rustc", "cargo", "cargo-build-sbf", "anchor", "cargo-kani", "cargo-audit", "cargo-deny"] as const;
const SWIFT_BINS = ["swift", "swiftc"] as const;
const KOTLIN_BINS = ["gradle", "kotlinc", "java"] as const;

function isExecutableFile(candidate: string): boolean {
  try {
    fs.accessSync(candidate, fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

function locateExecutable(name: string, extraDirs: readonly string[] = []): string | undefined {
  return onPath(name) ?? extraDirs.map((dir) => path.join(dir, name)).find(isExecutableFile);
}

function walkMatchingFiles(
  rootDir: string,
  skipDirs: ReadonlySet<string>,
  matchFile: (name: string) => boolean,
  skipHiddenDirs = false,
): string[] {
  const collected: string[] = [];
  const visit = (dir: string) => {
    let items: fs.Dirent[];
    try {
      items = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    items.sort((a, b) => a.name.localeCompare(b.name));
    for (const item of items) {
      if (item.isDirectory()) {
        if (skipDirs.has(item.name) || (skipHiddenDirs && item.name.startsWith("."))) continue;
        visit(path.join(dir, item.name));
      } else if (item.isFile() && matchFile(item.name)) {
        collected.push(path.join(dir, item.name));
      }
    }
  };
  visit(rootDir);
  return collected;
}

function stampPaths(
  root: string,
  files: readonly string[],
  clock?: { maxCtimeMs: number },
  genPrefix?: string,
  bins?: readonly { readonly name: string; readonly path: string | undefined }[],
): [string, string][] {
  const out: [string, string][] = [];
  for (const file of files) {
    try {
      const stat = fs.statSync(file, { bigint: true });
      if (clock && (!genPrefix || !path.resolve(file).startsWith(genPrefix))) {
        const ctimeMs = Number(stat.ctimeNs / 1_000_000n);
        if (ctimeMs > clock.maxCtimeMs) clock.maxCtimeMs = ctimeMs;
      }
      out.push([path.relative(root, file).replaceAll(path.sep, "/"), formatStamp(stat)]);
    } catch {
      continue;
    }
  }
  if (bins) {
    for (const { name, path: binPath } of bins) {
      if (!binPath) continue;
      try {
        out.push([`bin:${name}`, formatStamp(fs.statSync(binPath, { bigint: true }))]);
      } catch {
        continue;
      }
    }
  }
  return out;
}

function solanaIdlPaths(ownerDir: string): string[] {
  const paths = new Set<string>();
  const codamaPath = path.join(ownerDir, "codama.json");
  if (fs.existsSync(codamaPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(codamaPath, "utf8")) as { idl?: unknown };
      if (typeof parsed.idl === "string") {
        const resolved = path.resolve(ownerDir, parsed.idl);
        if (fs.existsSync(resolved)) paths.add(resolved);
      }
    } catch {
      // ignore invalid JSON during fast-stamp collection
    }
  }
  const targetIdl = path.join(ownerDir, "target", "idl");
  if (fs.existsSync(targetIdl)) {
    for (const entry of fs.readdirSync(targetIdl).sort()) {
      if (entry.endsWith(".json")) paths.add(path.join(targetIdl, entry));
    }
  }
  const rootIdl = path.join(ownerDir, "idl.json");
  if (fs.existsSync(rootIdl)) paths.add(rootIdl);
  return [...paths];
}

export function collectTargetFastStamps(
  lang: TargetLang,
  ownerDir: string,
  root: string,
  clock?: { maxCtimeMs: number },
): readonly [string, string][] {
  if (!fs.existsSync(ownerDir)) return [];
  const home = os.homedir();
  const genPrefix = `${path.resolve(ownerDir, "gen")}${path.sep}`;
  switch (lang) {
    case "rust": {
      const files = walkMatchingFiles(ownerDir, RUST_SKIP, (n) => n.endsWith(".rs") || n === "Cargo.toml" || n === "Cargo.lock");
      return stampPaths(root, files, clock, genPrefix);
    }
    case "python": {
      const rootFiles = PYTHON_ROOT_FILES.map((n) => path.join(ownerDir, n)).filter((f) => fs.existsSync(f));
      const walked = walkMatchingFiles(ownerDir, PYTHON_SKIP, (n) => n.endsWith(".py") || n.endsWith(".pyi") || n === "_vibestack.semgrep.yml", true);
      const unique = [...new Set([...rootFiles, ...walked])].sort((a, b) => a.localeCompare(b));
      return stampPaths(root, unique, clock, genPrefix);
    }
    case "solidity": {
      const extraDirs = [
        path.join(home, ".foundry", "bin"),
        path.join(home, ".cargo", "bin"),
        path.join(home, ".local", "bin"),
        "/opt/miniconda3/bin",
      ];
      const files = walkMatchingFiles(ownerDir, SOLIDITY_SKIP, (n) => n.endsWith(".sol") || n === "foundry.toml" || n === "remappings.txt" || n === ".gitmodules");
      return stampPaths(root, files, clock, undefined, SOLIDITY_BINS.map((name) => ({ name, path: locateExecutable(name, extraDirs) })));
    }
    case "solana": {
      const extraDirs = [
        path.join(home, ".cargo", "bin"),
        path.join(home, ".local", "share", "solana", "install", "active_release", "bin"),
      ];
      const files = [
        ...walkMatchingFiles(ownerDir, SOLANA_SKIP, (n) => n.endsWith(".rs") || n === "Anchor.toml" || n === "Cargo.toml" || n === "Cargo.lock" || n === "codama.json" || n.endsWith("_spec_meta.json")),
        ...solanaIdlPaths(ownerDir),
      ];
      return stampPaths(root, files, clock, undefined, SOLANA_BINS.map((name) => ({ name, path: locateExecutable(name, extraDirs) })));
    }
    case "swift": {
      const files = [
        ...walkMatchingFiles(ownerDir, SWIFT_SKIP, (n) => n.endsWith(".swift") || n === "Package.swift" || n === "Package.resolved"),
        ...walkMatchingFiles(ownerDir, SWIFT_SKIP, () => true)
          .filter((file) => /(?:^|\/)Sources\/[^/]+\/Resources\//.test(path.relative(ownerDir, file).replaceAll(path.sep, "/")) || /(?:^|\/)Tests\/[^/]+\/Resources\//.test(path.relative(ownerDir, file).replaceAll(path.sep, "/"))),
      ];
      return stampPaths(root, files, clock, undefined, SWIFT_BINS.map((name) => ({ name, path: locateExecutable(name) })));
    }
    case "kotlin": {
      const files = walkMatchingFiles(ownerDir, KOTLIN_SKIP, (n) => n.endsWith(".kt") || n.endsWith(".kts") || n === "build.gradle" || n === "settings.gradle" || n === "gradle.lockfile");
      return stampPaths(root, files, clock, undefined, KOTLIN_BINS.map((name) => ({ name, path: locateExecutable(name) })));
    }
    case "vibelang":
    case "ts":
    case "specs-only":
      return [];
  }
}
