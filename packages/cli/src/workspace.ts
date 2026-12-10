import fs from "node:fs";
import path from "node:path";

function unquote(token: string): string {
  const trimmed = token.trim();
  if (trimmed.length >= 2 && trimmed.startsWith("'") && trimmed.endsWith("'")) return trimmed.slice(1, -1).replaceAll("''", "'");
  if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) return trimmed.slice(1, -1).replace(/\\(.)/gu, "$1");
  return trimmed;
}

function flowGlobs(text: string): readonly string[] {
  const globs: string[] = [];
  let current = "";
  let quote: string | undefined;
  let depth = 0;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index] ?? "";
    if (quote !== undefined) {
      current += char;
      if (char === quote) {
        if (quote === "'" && text[index + 1] === "'") {
          current += "'";
          index += 1;
        } else quote = undefined;
      } else if (quote === '"' && char === "\\" && index + 1 < text.length) {
        current += text[index + 1];
        index += 1;
      }
      continue;
    }
    if (char === "'" || char === '"') quote = char;
    else if (char === "#" && (index === 0 || /\s/u.test(text[index - 1] ?? ""))) {
      while (index < text.length && text[index] !== "\n") index += 1;
      continue;
    } else if (char === "{" || char === "[") depth += 1;
    else if (char === "}" || char === "]") {
      if (depth === 0) break;
      depth -= 1;
    } else if (char === "," && depth === 0) {
      const glob = unquote(current);
      if (glob !== "") globs.push(glob);
      current = "";
      continue;
    }
    current += char;
  }
  const glob = unquote(current);
  if (glob !== "") globs.push(glob);
  return globs;
}

export function workspaceGlobs(rootDir: string): readonly string[] {
  const file = path.join(rootDir, "pnpm-workspace.yaml");
  if (!fs.existsSync(file)) return [];
  const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
  const start = lines.findIndex((line) => /^packages:(?:\s|$)/.test(line));
  if (start < 0) return [];
  const rest = (lines[start] ?? "").slice("packages:".length).trim();
  if (rest.startsWith("[")) return flowGlobs([rest.slice(1), ...lines.slice(start + 1)].join("\n"));
  if (rest !== "" && !rest.startsWith("#")) return [];
  const globs: string[] = [];
  for (const line of lines.slice(start + 1)) {
    const item = /^\s*-\s+(?:"([^"]+)"|'([^']+)'|([^"'#\s]+))\s*(?:#.*)?$/.exec(line);
    const glob = item?.[1] ?? item?.[2] ?? item?.[3];
    if (glob !== undefined) globs.push(glob);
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
