import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { isStd, readSpecs } from "vibestack/parse";
import { pending, pendingContracts, pendingKey, pendingSpecs, readReviewLock } from "vibestack/review";
import { staticTestFindings } from "vibestack/testing/check";
import { codeDirs, readSrc } from "vibestack/util";
import { defineCommand } from "../runner.ts";
import { workspaceDirs, workspaceGlobs } from "../workspace.ts";

const KINDS = ["uncited", "generatedOnly", "dangling", "driverImport", "unformalized"] as const;
type Kind = (typeof KINDS)[number];
type Totals = Record<Kind | "ledger", number>;

interface Entry {
  readonly kind: Kind;
  readonly file: string;
  readonly key: string;
  readonly at: string;
}

interface Snapshot {
  readonly entries: readonly Entry[];
  readonly ledger: number;
}

interface Finding {
  readonly kind: Kind;
  readonly file: string;
  readonly key: string;
  readonly base: number;
  readonly head: number;
  readonly at: readonly string[];
  readonly remedy: string;
}

interface PrGate {
  readonly base: string;
  readonly unreadableBase?: string;
  readonly roots: readonly string[];
  readonly added: readonly Finding[];
  readonly totals: { readonly base: Totals; readonly head: Totals };
}

const REMEDY: Record<Kind, string> = {
  uncited: `cite the story or rule in the it or describe title, e.g. 'Check out (spec/index.md, "Story: Check out")'; fold the test into the journey that cites it; or propose deleting it`,
  generatedOnly: "route the test through src/, or propose deleting it",
  dangling: "point the citation at the current heading",
  driverImport: "import gen/ as types only",
  unformalized: "write one ### rule for each thing the story requires, or add a quint block that says what the prose says",
};

const TITLE: Record<Kind, string> = {
  uncited: "tests that cite no story or rule",
  generatedOnly: "tests that touch only generated code",
  dangling: "citations that name no story or rule",
  driverImport: "drivers that import gen/ as more than types",
  unformalized: "stories without rules or rules without a quint block",
};

const UNFORMALIZED = new Set(["story has no rules", "not formalized"]);

const git = (cwd: string, args: readonly string[]) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });

function checkScript(dir: string): string | undefined {
  const file = path.join(dir, "package.json");
  if (!fs.existsSync(file)) return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return undefined;
  }
  if (typeof parsed !== "object" || parsed === null || !("scripts" in parsed)) return undefined;
  const scripts: unknown = parsed.scripts;
  if (typeof scripts !== "object" || scripts === null || !("check" in scripts)) return undefined;
  return typeof scripts.check === "string" ? scripts.check : undefined;
}

function specRoots(tree: string): readonly string[] {
  const nested = workspaceDirs(tree, workspaceGlobs(tree)).filter((dir) => /spec\.ts check$/.test(checkScript(path.join(tree, dir)) ?? ""));
  return [".", ...nested];
}

function located(stagePrinted: string): { readonly file: string; readonly rest: string } {
  const lined = /^(.+?):\d+(.*)$/.exec(stagePrinted);
  if (lined?.[1] !== undefined) return { file: lined[1], rest: lined[2] ?? "" };
  const colon = stagePrinted.indexOf(": ");
  return { file: colon < 0 ? stagePrinted : stagePrinted.slice(0, colon), rest: "" };
}

function snapshot(tree: string, roots: readonly string[], rename: (file: string) => string): Snapshot {
  const entries: Entry[] = [];
  let ledger = 0;
  for (const root of roots) {
    const dir = path.join(tree, root);
    const prefix = root === "." ? "" : `${root}/`;
    const add = (kind: Kind, printed: string, keyOf: (file: string, rest: string) => string) => {
      const { file, rest } = located(printed);
      const named = rename(prefix + file);
      entries.push({ kind, file: named, key: keyOf(named, rest), at: prefix + printed });
    };
    const specs = readSpecs(dir);
    for (const code of codeDirs(dir)) {
      const found = staticTestFindings(dir, code, specs);
      for (const printed of found.uncited) add("uncited", printed, (file) => file);
      for (const printed of found.generatedOnly) add("generatedOnly", printed, (file) => file);
      for (const printed of found.dangling) add("dangling", printed, (file, rest) => file + rest.replace(/^(\s+)([^,]+)/, (_, gap: string, spec: string) => gap + rename(prefix + spec)));
      for (const printed of found.driverImports) add("driverImport", printed, (file, rest) => file + rest);
    }
    const lock = readReviewLock(dir);
    const locks = new Map(specs.map((spec) => [spec.file, lock.specs[spec.file] ?? {}]));
    const todo = specs.filter((spec) => !isStd(spec.file)).flatMap((spec) => pending(dir, spec, specs, locks, () => []).map((item) => ({ spec, item })));
    for (const { spec, item } of todo) {
      if (!UNFORMALIZED.has(item.status)) continue;
      const file = rename(prefix + spec.file);
      entries.push({ kind: "unformalized", file, key: `${file}  ${pendingKey(item)}  ${item.status}`, at: prefix + item.where });
    }
    ledger += todo.length + pendingSpecs(dir, specs, lock).length + pendingContracts(dir, readSrc(dir), lock).length;
  }
  return { entries, ledger };
}

function linkInstalls(head: string, tree: string): void {
  for (const dir of [".", ...workspaceDirs(head, workspaceGlobs(head))]) {
    const installed = path.join(head, dir, "node_modules");
    const link = path.join(tree, dir, "node_modules");
    if (fs.existsSync(installed) && fs.existsSync(path.dirname(link)) && !fs.existsSync(link)) fs.symlinkSync(installed, link);
  }
}

function renamesSince(rootDir: string, base: string): Map<string, string> {
  const fields = git(rootDir, ["diff", "-M", "--name-status", "-z", "--end-of-options", base]).split("\0");
  const renames = new Map<string, string>();
  const deleted: string[] = [];
  for (let i = 0; i < fields.length; i++) {
    const status = fields[i] ?? "";
    if (/^[RC]/.test(status)) {
      const [from, to] = [fields[i + 1], fields[i + 2]];
      if (status.startsWith("R") && from !== undefined && to !== undefined) renames.set(from, to);
      i += 2;
    } else if (status) {
      if (status.startsWith("D") && fields[i + 1] !== undefined) deleted.push(fields[i + 1]!);
      i += 1;
    }
  }
  // `git diff <base>` cannot see an untracked file, so a plain `mv` in the worktree (not yet `git add`ed)
  // looks like a deletion plus a brand-new file. Pair a deleted path with an untracked file of identical
  // content, which is exactly the rename the head snapshot already reflects.
  if (deleted.length) {
    const untracked = git(rootDir, ["ls-files", "--others", "--exclude-standard", "-z"]).split("\0").filter(Boolean);
    const byHash = new Map<string, string[]>();
    for (const file of untracked) {
      try {
        if (!fs.statSync(path.join(rootDir, file)).isFile()) continue;
        const hash = git(rootDir, ["hash-object", "--", file]).trim();
        byHash.set(hash, [...(byHash.get(hash) ?? []), file]);
      } catch { continue; }
    }
    for (const from of deleted) {
      const entry = git(rootDir, ["ls-tree", "-z", base, "--", from]).split("\0")[0] ?? "";
      const blob = /^\d+ blob ([0-9a-f]+)\t/.exec(entry)?.[1];
      const to = blob === undefined ? undefined : byHash.get(blob)?.shift();
      if (to !== undefined) renames.set(from, to);
    }
  }
  return renames;
}

function totals(entries: readonly Entry[], ledger: number): Totals {
  const counted: Totals = { uncited: 0, generatedOnly: 0, dangling: 0, driverImport: 0, unformalized: 0, ledger };
  for (const entry of entries) counted[entry.kind] += 1;
  return counted;
}

function addedOver(was: readonly Entry[], now: readonly Entry[]): Finding[] {
  const tally = new Map<string, { kind: Kind; file: string; key: string; base: number; at: string[] }>();
  for (const entry of was) {
    const id = `${entry.kind}\0${entry.key}`;
    const known = tally.get(id) ?? { kind: entry.kind, file: entry.file, key: entry.key, base: 0, at: [] };
    tally.set(id, { ...known, base: known.base + 1 });
  }
  for (const entry of now) {
    const id = `${entry.kind}\0${entry.key}`;
    const known = tally.get(id) ?? { kind: entry.kind, file: entry.file, key: entry.key, base: 0, at: [] };
    tally.set(id, { ...known, file: entry.file, at: [...known.at, entry.at] });
  }
  return [...tally.values()]
    .filter((item) => item.at.length > item.base)
    .map((item) => ({ kind: item.kind, file: item.file, key: item.key, base: item.base, head: item.at.length, at: item.at, remedy: REMEDY[item.kind] }))
    .sort((a, b) => KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind) || a.key.localeCompare(b.key));
}

function describe(gate: PrGate): string[] {
  const lines: string[] = gate.unreadableBase === undefined ? [] : [`cannot read the base ${gate.base.slice(0, 7)}, so every problem in the head counts as added: ${gate.unreadableBase}`];
  for (const kind of KINDS) {
    const found = gate.added.filter((item) => item.kind === kind);
    if (!found.length) continue;
    lines.push(`${TITLE[kind]} (${String(found.length)}): ${REMEDY[kind]}`);
    for (const item of found) lines.push(...item.at.map((at) => `  ${at}`));
  }
  const { base, head } = gate.totals;
  lines.push(`totals over ${gate.base.slice(0, 7)}: ${KINDS.map((kind) => `${kind} ${String(base[kind])}->${String(head[kind])}`).join(", ")}`);
  lines.push(`ledger items pending: base ${String(base.ledger)}, head ${String(head.ledger)} (the push check records them once every other stage passes)`);
  return lines;
}

export const prGateCommand = defineCommand({
  name: "pr-gate",
  summary: "Fail on uncited or generated-only tests, broken citations, drivers importing gen/ and unformalized stories or rules this change adds over its base",
  usage: "pnpm cli pr-gate [--base <rev>] [--json]",
  flags: {
    base: { kind: "string", description: "Commit to compare with; defaults to the merge-base with origin/develop" },
  },
  run: ({ flags, positionals }, ctx) => {
    if (positionals.length > 0) {
      return { ok: false, exitCode: 2, message: `Unexpected positional argument "${positionals[0] ?? ""}". Pass --base <rev> instead.` };
    }
    if (flags.base !== undefined && flags.base.trim() === "") {
      return { ok: false, exitCode: 2, message: "--base must not be empty. Pass a commit, tag or branch, or omit it to compare with the merge-base with origin/develop." };
    }
    const requested = flags.base?.trim();
    if (requested?.startsWith("-")) {
      return { ok: false, exitCode: 2, message: '--base must not start with "-".' };
    }
    let base: string;
    try {
      const target = requested ?? git(ctx.rootDir, ["merge-base", "HEAD", "origin/develop"]).trim();
      if (target.startsWith("-")) {
        throw new Error(`invalid base revision "${target}"`);
      }
      base = git(ctx.rootDir, ["rev-parse", "--verify", "--end-of-options", `${target}^{commit}`]).trim();
      if (!/^[0-9a-f]{40,64}$/.test(base)) {
        throw new Error(`expected a single commit revision, got "${target}"`);
      }
    } catch (error: unknown) {
      return { ok: false, exitCode: 2, message: `cannot resolve the base: ${error instanceof Error ? error.message : String(error)}` };
    }
    const scratch = path.join(ctx.rootDir, ".cache", "pr-gate");
    fs.mkdirSync(scratch, { recursive: true });
    const work = fs.mkdtempSync(path.join(scratch, `${base.slice(0, 12)}-`));
    const tree = path.join(work, "tree");
    const archive = path.join(work, "base.tar");
    fs.mkdirSync(tree);
    try {
      try {
        git(ctx.rootDir, ["archive", "--format=tar", "-o", archive, "--end-of-options", base]);
        execFileSync("tar", ["-xf", archive, "-C", tree], { stdio: ["ignore", "ignore", "pipe"] });
      } catch (error: unknown) {
        return { ok: false, exitCode: 2, message: `cannot archive ${base}: ${error instanceof Error ? error.message : String(error)}` };
      }
      linkInstalls(ctx.rootDir, tree);
      const renames = renamesSince(ctx.rootDir, base);
      const roots = specRoots(ctx.rootDir);
      let now: Snapshot;
      try {
        now = snapshot(ctx.rootDir, roots, (file) => file);
      } catch (error: unknown) {
        return { ok: false, exitCode: 2, message: `cannot read the head: ${error instanceof Error ? error.message : String(error)}` };
      }
      let was: Snapshot = { entries: [], ledger: 0 };
      let unreadableBase: string | undefined;
      try {
        was = snapshot(tree, specRoots(tree), (file) => renames.get(file) ?? file);
      } catch (error: unknown) {
        unreadableBase = error instanceof Error ? error.message : String(error);
      }
      const gate: PrGate = {
        base,
        ...unreadableBase === undefined ? {} : { unreadableBase },
        roots,
        added: addedOver(was.entries, now.entries),
        totals: { base: totals(was.entries, was.ledger), head: totals(now.entries, now.ledger) },
      };
      const lines = describe(gate);
      if (!gate.added.length) return { ok: true, data: gate, lines };
      if (!ctx.json) ctx.io.writeErr(`${lines.join("\n")}\n`);
      return { ok: false, exitCode: 1, message: `${String(gate.added.length)} problems this change adds over ${base.slice(0, 7)}`, data: gate };
    } finally {
      fs.rmSync(work, { recursive: true, force: true });
    }
  },
});
