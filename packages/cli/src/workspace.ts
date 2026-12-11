import fs from "node:fs";
import path from "node:path";

export function workspaceGlobs(rootDir: string): readonly string[] {
  const file = path.join(rootDir, "pnpm-workspace.yaml");
  if (!fs.existsSync(file)) return [];
  const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
  const start = lines.findIndex((line) => /^packages:\s*(?:#.*)?$/.test(line));
  if (start < 0) return [];
  const globs: string[] = [];
  for (const line of lines.slice(start + 1)) {
    const item = /^\s*-\s+(["']?)([^"'#\s]+)\1\s*(?:#.*)?$/.exec(line);
    if (item?.[2] !== undefined) globs.push(item[2]);
    else if (/^\s*#/.test(line)) continue;
    else if (/^\S/.test(line)) break;
  }
  return globs;
}

export function workspaceDirs(rootDir: string, globs: readonly string[]): readonly string[] {
  const manifest = (glob: string) => `${glob.replace(/^(?:\.\/)+/, "").replace(/\/+$/, "")}/package.json`;
  const include = globs.filter((glob) => !glob.startsWith("!")).map(manifest);
  if (include.length === 0) return [];
  const exclude = ["**/node_modules/**", ...globs.filter((glob) => glob.startsWith("!")).map((glob) => manifest(glob.slice(1)))];
  const dirs = fs.globSync(include, { cwd: rootDir, exclude }).map((file) => path.dirname(file).split(path.sep).join("/"));
  return [...new Set(dirs)].filter((dir) => dir !== ".").sort();
}
