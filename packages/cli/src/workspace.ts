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
  const inside = (glob: string) => !path.isAbsolute(glob) && !glob.split("/").includes("..");
  const include = globs.filter((glob) => !glob.startsWith("!") && inside(glob)).map(manifest);
  if (include.length === 0) return [];
  const exclude = ["**/node_modules/**", ...globs.filter((glob) => glob.startsWith("!") && inside(glob.slice(1))).map((glob) => manifest(glob.slice(1)))];
  const dirs = fs.globSync(include, { cwd: rootDir, exclude }).map((file) => path.dirname(file).split(path.sep).join("/"));
  const contained = (dir: string) => {
    if (path.isAbsolute(dir)) return false;
    const rel = path.relative(rootDir, path.resolve(rootDir, dir));
    return rel !== "" && rel !== ".." && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel);
  };
  return [...new Set(dirs)].filter(contained).sort();
}
