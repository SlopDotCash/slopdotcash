import fs from "node:fs";
import path from "node:path";
import { defineCommand } from "../runner.ts";
import { workspaceDirs, workspaceGlobs } from "../workspace.ts";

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

const WORKSPACE_READ_ERROR_CODES = new Set(["EACCES", "EISDIR", "ELOOP", "ENOENT", "ENOTDIR", "EPERM"]);

function isWorkspaceReadError(error: unknown): boolean {
  const code = (error as NodeJS.ErrnoException | null)?.code;
  return typeof code === "string" && WORKSPACE_READ_ERROR_CODES.has(code);
}

function listWorkspacePackages(rootDir: string): readonly PackageSummary[] {
  let globs: readonly string[];
  try {
    globs = workspaceGlobs(rootDir);
  } catch (error) {
    // Only an unreadable workspace file falls back to the default globs.
    // Anything else (e.g. a future parse failure) must surface, not be
    // silently reported as the apps/*/packages/* layout.
    if (!isWorkspaceReadError(error)) throw error;
    globs = [];
  }
  const results: PackageSummary[] = [];
  for (const relPath of workspaceDirs(rootDir, globs.length > 0 ? globs : ["apps/*", "packages/*"])) {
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
  run: ({ flags, positionals }, ctx) => {
    if (positionals.length > 0) {
      return { ok: false, message: `Unexpected positional argument "${positionals[0] ?? ""}". Pass --package <name|path> instead.`, exitCode: 2 };
    }
    const requested = flags.package?.trim();
    if (flags.package !== undefined && !requested) {
      return { ok: false, message: "--package must not be empty.", exitCode: 2 };
    }
    const rootManifest = readJsonRecord(path.join(ctx.rootDir, "package.json"));
    const project = typeof rootManifest?.name === "string" ? rootManifest.name : path.basename(ctx.rootDir);
    const allPackages = listWorkspacePackages(ctx.rootDir);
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
