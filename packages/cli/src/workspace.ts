import fs from "node:fs";
import path from "node:path";
import { parsePnpmWorkspacePackages } from "vibestack/util";

export function workspaceGlobs(rootDir: string): readonly string[] {
  const file = path.join(rootDir, "pnpm-workspace.yaml");
  if (!fs.existsSync(file)) return [];
  return parsePnpmWorkspacePackages(fs.readFileSync(file, "utf8")) ?? [];
}

export function workspaceDirs(rootDir: string, globs: readonly string[]): readonly string[] {
  const manifest = (glob: string) => `${glob.replace(/^(?:\.\/)+/, "").replace(/\/+$/, "")}/package.json`;
  const cleaned = globs.map((glob) => glob.trim()).filter((glob) => glob !== "");
  const include = cleaned.filter((glob) => !glob.startsWith("!")).map(manifest);
  if (include.length === 0) return [];
  const exclude = ["**/node_modules/**", ...cleaned.filter((glob) => glob.startsWith("!")).map((glob) => manifest(glob.slice(1).trim()))];
  const dirs = fs.globSync(include, { cwd: rootDir, exclude }).map((file) => path.dirname(file).split(path.sep).join("/"));
  return [...new Set(dirs)].filter((dir) => dir !== ".").sort();
}
