import fs from "node:fs";
import path from "node:path";
import { parsePnpmWorkspacePackages } from "vibestack/util";

/**
 * The workspace globs the project declares, or undefined when it declares
 * none. An explicitly empty list is a declaration: it means no workspace
 * packages, which is different from declaring nothing at all.
 */
export function workspaceGlobs(rootDir: string): readonly string[] | undefined {
  const file = path.join(rootDir, "pnpm-workspace.yaml");
  if (fs.existsSync(file)) {
    const parsed = parsePnpmWorkspacePackages(fs.readFileSync(file, "utf8"));
    if (parsed !== undefined) return parsed;
  }
  const manifest = path.join(rootDir, "package.json");
  if (!fs.existsSync(manifest)) return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(fs.readFileSync(manifest, "utf8").replace(/^\uFEFF/, ""));
  } catch {
    return undefined;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return undefined;
  const workspaces = (parsed as { readonly workspaces?: unknown }).workspaces;
  const raw = Array.isArray(workspaces)
    ? workspaces
    : typeof workspaces === "object" && workspaces !== null && Array.isArray((workspaces as { readonly packages?: unknown }).packages)
      ? (workspaces as { readonly packages: readonly unknown[] }).packages
      : undefined;
  return raw === undefined ? undefined : raw.filter((item): item is string => typeof item === "string");
}

export function workspaceDirs(rootDir: string, globs: readonly string[]): readonly string[] {
  const manifest = (glob: string) => `${glob.replace(/^(?:\.\/)+/, "").replace(/\/+$/, "")}/package.json`;
  const include = globs.filter((glob) => !glob.startsWith("!")).map(manifest);
  if (include.length === 0) return [];
  const exclude = ["**/node_modules/**", ...globs.filter((glob) => glob.startsWith("!")).map((glob) => manifest(glob.slice(1)))];
  const dirs = fs.globSync(include, { cwd: rootDir, exclude }).map((file) => path.dirname(file).split(path.sep).join("/"));
  return [...new Set(dirs)].filter((dir) => dir !== ".").sort();
}
