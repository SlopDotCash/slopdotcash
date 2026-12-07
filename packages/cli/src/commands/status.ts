import fs from "node:fs";
import path from "node:path";
import { defineCommand } from "../runner.ts";

interface PackageSummary {
  readonly name: string;
  readonly path: string;
  readonly scripts: readonly string[];
  readonly hasGen: boolean;
}

interface WorkspaceStatus {
  readonly project: string;
  readonly rootGen: boolean;
  readonly specs: readonly string[];
  readonly packages: readonly PackageSummary[];
}

function readJsonRecord(filePath: string): Record<string, unknown> | undefined {
  if (!fs.existsSync(filePath)) return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return undefined;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return undefined;
  return parsed as Record<string, unknown>;
}

function readScriptNames(manifest: Record<string, unknown>): readonly string[] {
  const scripts = manifest.scripts;
  if (typeof scripts !== "object" || scripts === null || Array.isArray(scripts)) return [];
  return Object.keys(scripts).sort();
}

function listSpecs(rootDir: string): readonly string[] {
  const specDir = path.join(rootDir, "spec");
  if (!fs.existsSync(specDir)) return [];
  return fs
    .globSync("**/*.md", { cwd: specDir })
    .map((rel) => `spec/${rel.split(path.sep).join("/")}`)
    .sort();
}

function parseYamlListScalar(raw: string): string | undefined {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return undefined;
  if (trimmed.startsWith('"')) {
    const match = /^"((?:\\.|[^"\\])*)"\s*(?:#.*)?$/u.exec(trimmed);
    if (!match) return undefined;
    try {
      const parsed: unknown = JSON.parse(`"${match[1] ?? ""}"`);
      return typeof parsed === "string" ? parsed : undefined;
    } catch {
      return undefined;
    }
  }
  if (trimmed.startsWith("'")) {
    const match = /^'((?:''|[^'])*)'\s*(?:#.*)?$/u.exec(trimmed);
    return match?.[1] !== undefined ? match[1].replaceAll("''", "'") : undefined;
  }
  return trimmed.replace(/\s+#.*$/u, "").trim();
}

function parseYamlFlowSequence(lines: readonly string[], startIndex: number, firstLineTail: string): readonly string[] | undefined {
  const patterns: string[] = [];
  let token = "";
  let quote: '"' | "'" | undefined;
  let braceDepth = 0;

  const flushToken = (): boolean => {
    const trimmed = token.trim();
    token = "";
    if (trimmed.length === 0) return true;
    const parsed = parseYamlListScalar(trimmed);
    if (parsed === undefined) return false;
    if (parsed.length > 0) patterns.push(parsed);
    return true;
  };

  for (let lineIdx = startIndex; lineIdx < lines.length; lineIdx += 1) {
    const segment = lineIdx === startIndex ? firstLineTail : (lines[lineIdx] ?? "");
    for (let i = 0; i < segment.length; i += 1) {
      const ch = segment[i] ?? "";
      if (quote === '"') {
        token += ch;
        if (ch === "\\" && i + 1 < segment.length) {
          i += 1;
          token += segment[i] ?? "";
        } else if (ch === '"') {
          quote = undefined;
        }
        continue;
      }
      if (quote === "'") {
        token += ch;
        if (ch === "'") {
          if (segment[i + 1] === "'") {
            i += 1;
            token += "'";
          } else {
            quote = undefined;
          }
        }
        continue;
      }
      if ((ch === '"' || ch === "'") && token.trim().length === 0) {
        quote = ch;
        token += ch;
        continue;
      }
      if (ch === "#" && (token.length === 0 || /\s$/u.test(token))) {
        break;
      }
      if (ch === "{") {
        braceDepth += 1;
        token += ch;
        continue;
      }
      if (ch === "}" && braceDepth > 0) {
        braceDepth -= 1;
        token += ch;
        continue;
      }
      if (ch === "," && braceDepth === 0) {
        if (!flushToken()) return undefined;
        continue;
      }
      if (ch === "]" && braceDepth === 0) {
        const trailing = segment.slice(i + 1).trim();
        if (trailing.length > 0 && !trailing.startsWith("#")) return undefined;
        if (!flushToken()) return undefined;
        return patterns;
      }
      token += ch;
    }
    if (quote !== undefined) return undefined;
    if (token.trim().length > 0) token += " ";
  }
  return undefined;
}

function readPnpmWorkspacePatterns(rootDir: string): readonly string[] | undefined {
  const filePath = path.join(rootDir, "pnpm-workspace.yaml");
  if (!fs.existsSync(filePath)) return undefined;
  let raw: string;
  try {
    raw = fs.readFileSync(filePath, "utf8");
  } catch {
    return undefined;
  }
  const stripped = raw.startsWith("\uFEFF") ? raw.slice(1) : raw;
  const lines = stripped.split(/\r?\n/u);
  const flowIndex = lines.findIndex((line) => /^packages\s*:\s*\[/u.test(line));
  if (flowIndex >= 0) {
    const firstLine = lines[flowIndex] ?? "";
    const openBracket = firstLine.indexOf("[");
    return parseYamlFlowSequence(lines, flowIndex, firstLine.slice(openBracket + 1));
  }
  const start = lines.findIndex((line) => /^packages\s*:\s*(?:#.*)?$/u.test(line));
  if (start < 0) return undefined;
  const patterns: string[] = [];
  let sawSequenceItem = false;
  for (const line of lines.slice(start + 1)) {
    const trimmed = line.trim();
    if (trimmed === "" || trimmed.startsWith("#")) continue;
    const item = /^\s*-(?:\s+(.*))?$/u.exec(line);
    if (!item) break;
    sawSequenceItem = true;
    const parsed = item[1] !== undefined ? parseYamlListScalar(item[1]) : undefined;
    if (parsed !== undefined && parsed.length > 0) patterns.push(parsed);
  }
  return sawSequenceItem ? patterns : undefined;
}

function readManifestWorkspaces(rootManifest: Record<string, unknown> | undefined): readonly string[] | undefined {
  const raw = rootManifest?.workspaces;
  if (Array.isArray(raw)) {
    return raw.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
  }
  if (typeof raw === "object" && raw !== null && "packages" in raw && Array.isArray(raw.packages)) {
    return raw.packages.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
  }
  return undefined;
}

function normalizeGlobPattern(raw: string): string {
  return raw.trim().replaceAll("\\", "/").replace(/^(?:\.\/)+/u, "").replace(/\/+$/u, "");
}

function listWorkspacePackages(rootDir: string, rootManifest: Record<string, unknown> | undefined): readonly PackageSummary[] {
  const configured = readPnpmWorkspacePatterns(rootDir) ?? readManifestWorkspaces(rootManifest) ?? ["apps/*", "packages/*"];
  const includePatterns: string[] = [];
  const excludePatterns: string[] = ["**/node_modules/**", "**/.git/**"];
  for (const rawPattern of configured) {
    const trimmed = rawPattern.trim();
    if (trimmed.startsWith("!")) {
      const neg = normalizeGlobPattern(trimmed.slice(1));
      if (neg.length === 0 || neg === ".") continue;
      excludePatterns.push(neg, `${neg}/**`, `${neg}/package.json`);
      if (neg.endsWith("/**")) {
        const base = neg.slice(0, -3);
        if (base.length > 0) excludePatterns.push(base, `${base}/package.json`);
      }
    } else {
      const pos = normalizeGlobPattern(trimmed);
      if (pos.length === 0 || pos === ".") continue;
      includePatterns.push(pos.endsWith("/package.json") ? pos : `${pos}/package.json`);
    }
  }
  if (includePatterns.length === 0) return [];
  const matchedManifests = fs.globSync(includePatterns, { cwd: rootDir, exclude: excludePatterns });
  const relDirs = [
    ...new Set(
      matchedManifests
        .map((rel) => path.posix.dirname(rel.split(path.sep).join("/")))
        .filter((dir) => dir !== "" && dir !== "."),
    ),
  ].sort((a, b) => a.localeCompare(b));

  const results: PackageSummary[] = [];
  for (const relPath of relDirs) {
    const pkgDir = path.join(rootDir, relPath);
    const manifest = readJsonRecord(path.join(pkgDir, "package.json"));
    if (!manifest) continue;
    const name = typeof manifest.name === "string" && manifest.name.length > 0 ? manifest.name : relPath;
    results.push({
      name,
      path: relPath,
      scripts: readScriptNames(manifest),
      hasGen: fs.existsSync(path.join(pkgDir, "gen")),
    });
  }
  return results;
}

function normalizePackagePath(baseDir: string, rootDir: string, rawPath: string): string {
  const resolved = path.resolve(baseDir, rawPath.replaceAll("\\", "/"));
  return path.relative(rootDir, resolved).split(path.sep).join("/");
}

function filterPackages(
  allPackages: readonly PackageSummary[],
  requested: string,
  rootDir: string,
  cwd: string,
): readonly PackageSummary[] {
  const fromRoot = normalizePackagePath(rootDir, rootDir, requested);
  const direct = allPackages.filter((pkg) => pkg.name === requested || pkg.path === fromRoot);
  if (direct.length > 0 || cwd === rootDir) return direct;
  const fromCwd = normalizePackagePath(cwd, rootDir, requested);
  return allPackages.filter((pkg) => pkg.path === fromCwd);
}

function formatStatus(status: WorkspaceStatus): readonly string[] {
  const nameWidth = Math.max(7, ...status.packages.map((pkg) => pkg.name.length)) + 2;
  const pathWidth = Math.max(4, ...status.packages.map((pkg) => pkg.path.length)) + 2;
  const lines = [
    `${status.project}  specs:${String(status.specs.length)}  packages:${String(status.packages.length)}  gen:${status.rootGen ? "present" : "absent"}`,
  ];
  for (const pkg of status.packages) {
    const scripts = pkg.scripts.length > 0 ? pkg.scripts.join(", ") : "-";
    lines.push(`  ${pkg.name.padEnd(nameWidth)}${pkg.path.padEnd(pathWidth)}[${scripts}]`);
  }
  return lines;
}

export const statusCommand = defineCommand({
  name: "status",
  summary: "Inspect workspace packages, specs, and generated outputs",
  usage: "pnpm cli status [--package <name|path>] [--json]",
  flags: {
    package: {
      kind: "string",
      short: "p",
      description: "Filter to one workspace package by name or relative path",
    },
  },
  run: ({ flags }, ctx) => {
    const requested = flags.package?.trim();
    if (flags.package !== undefined && !requested) {
      return { ok: false, message: "--package must not be empty.", exitCode: 2 };
    }
    const rootManifest = readJsonRecord(path.join(ctx.rootDir, "package.json"));
    const project = typeof rootManifest?.name === "string" ? rootManifest.name : path.basename(ctx.rootDir);
    const allPackages = listWorkspacePackages(ctx.rootDir, rootManifest);
    const packages = requested !== undefined ? filterPackages(allPackages, requested, ctx.rootDir, ctx.cwd) : allPackages;

    if (requested !== undefined && packages.length === 0) {
      const available = allPackages.map((pkg) => pkg.name).join(", ") || "none";
      return {
        ok: false,
        message: `Unknown workspace package "${requested}". Available: ${available}.`,
      };
    }

    const data: WorkspaceStatus = {
      project,
      rootGen: fs.existsSync(path.join(ctx.rootDir, "gen")),
      specs: listSpecs(ctx.rootDir),
      packages,
    };
    return { ok: true, data, lines: formatStatus(data) };
  },
});
