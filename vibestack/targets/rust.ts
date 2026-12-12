import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { entry, recall, store } from "../cache.ts";
import { cacheDirectory } from "../config.ts";
import { emitRustOwner, isGenInWorkspace, isWorkspaceManifest, parseWorkspaceMemberDirs } from "../gen/rust.ts";
import { policyLintStageFailure } from "../lint-polyglot.ts";
import { exec, writeWhole } from "../run.ts";
import type { TestProfile } from "../testing/profile.ts";
import { digest, readRawCargoPackageName } from "../util.ts";
import {
  collectOwnerFiles,
  computeOwnerFastStamps,
  computeOwnerFingerprint,
  findBinaryIn,
  finishVerifyOutcome,
  isFormatSkipped,
  probeToolVersion,
  runCargoCommand,
  runGroupedReplayBatch,
  runVerifyTool,
} from "./shared.ts";
import type {
  ReplayRequest,
  StageOutcome,
  TargetBackend,
  TargetFingerprint,
  TestRequest,
  TypecheckRequest,
  VerifyRequest,
} from "./types.ts";

const RUST_EXTENSIONS = [".rs"] as const;
const RUST_MANIFESTS = ["Cargo.toml"] as const;
const RUST_LOCKFILES = ["Cargo.lock"] as const;
const RUST_IGNORE_DIRS = ["target"] as const;

const SKIP_DIRS = new Set(["target", ".git", "node_modules", ".spec-cache", ".turbo"]);

const STRICT_CLIPPY_FLAGS = [
  "-D", "warnings",
  "-D", "clippy::unwrap_used",
  "-D", "clippy::expect_used",
  "-D", "clippy::panic",
  "-D", "clippy::todo",
  "-D", "clippy::unimplemented",
  "-D", "clippy::dbg_macro",
] as const;

const CLIPPY_TEST_ALLOW_KEYS = [
  "allow-unwrap-in-tests",
  "allow-expect-in-tests",
  "allow-panic-in-tests",
  "allow-dbg-in-tests",
] as const;

const isRustFile = (name: string): boolean => name.endsWith(".rs") || name === "Cargo.toml" || name === "Cargo.lock";

function isRustTestFile(relPosixPath: string): boolean {
  return /(?:^|\/)tests\/.*\.rs$/.test(relPosixPath) || /_test\.rs$/.test(relPosixPath);
}

function cargoExtraDirs(): string[] {
  return [path.join(os.homedir(), ".cargo", "bin")];
}

function findRustBin(name: string): string | undefined {
  return findBinaryIn(name, cargoExtraDirs());
}

export { isWorkspaceManifest };

export function resolveUserCargoFmtArgs(ownerDir: string, ownerManifest: string): string[] | undefined {
  if (!isWorkspaceManifest(ownerManifest)) {
    return ["fmt", "--manifest-path", ownerManifest, "--", "--check"];
  }
  const genDir = path.resolve(ownerDir, "gen");
  const members = parseWorkspaceMemberDirs(ownerDir, ownerManifest);
  if (members.length === 0) {
    return ["fmt", "--all", "--", "--check"];
  }
  const userMembers = members.filter((d) => path.resolve(d) !== genDir);
  if (userMembers.length === 0) return undefined;
  const pkgs = userMembers
    .map((d) => readRawCargoPackageName(path.join(d, "Cargo.toml")))
    .filter((name): name is string => Boolean(name));
  if (pkgs.length === 0) return ["fmt", "--all", "--", "--check"];
  return ["fmt", "--check", ...pkgs.flatMap((pkg) => ["-p", pkg])];
}

export function ensureClippyConfDir(root: string, ownerDir: string): string | undefined {
  let userContent = "";
  for (let dir = path.resolve(ownerDir); ; dir = path.dirname(dir)) {
    let found = false;
    for (const name of [".clippy.toml", "clippy.toml"]) {
      const candidate = path.join(dir, name);
      if (!fs.statSync(candidate, { throwIfNoEntry: false })?.isFile()) continue;
      try {
        userContent = fs.readFileSync(candidate, "utf8");
      } catch {
        return undefined;
      }
      found = true;
      break;
    }
    if (found || path.dirname(dir) === dir) break;
  }
  const lines = userContent.split("\n");
  const present = new Map<string, boolean>();
  let headerAt = -1;
  let depth = 0;
  let triple: string | undefined;
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index] ?? "";
    if (triple === undefined && depth === 0) {
      if (/^\s*\[\[?[A-Za-z0-9_."'-]+(?:\s*\.\s*[A-Za-z0-9_."'-]+)*\s*\]\]?\s*(?:#.*)?\r?$/.test(line)) {
        headerAt = index;
        break;
      }
      for (const key of CLIPPY_TEST_ALLOW_KEYS) {
        const match = new RegExp(`^\\s*(?:"${key}"|'${key}'|${key})\\s*=\\s*(false\\b)?`).exec(line);
        if (match) present.set(key, match[1] !== undefined);
      }
    }
    let quote: string | undefined;
    for (let i = 0; i < line.length; i++) {
      const rest = line.slice(i);
      if (triple !== undefined) {
        if (triple === '"""' && line[i] === "\\") i++;
        else if (rest.startsWith(triple)) {
          triple = undefined;
          i += 2;
        }
        continue;
      }
      if (quote !== undefined) {
        if (quote === '"' && line[i] === "\\") i++;
        else if (line[i] === quote) quote = undefined;
        continue;
      }
      if (rest.startsWith('"""') || rest.startsWith("'''")) {
        triple = rest.slice(0, 3);
        i += 2;
        continue;
      }
      const ch = line[i];
      if (ch === "#") break;
      if (ch === '"' || ch === "'") quote = ch;
      else if (ch === "[" || ch === "{") depth++;
      else if (ch === "]" || ch === "}") depth = Math.max(0, depth - 1);
    }
  }
  if ([...present.values()].some(Boolean)) return undefined;
  const missingLines = CLIPPY_TEST_ALLOW_KEYS
    .filter((key) => !present.has(key))
    .map((key) => `${key} = true`);
  let merged: string;
  if (headerAt === -1) {
    merged = userContent
      ? `${userContent.trimEnd()}\n${missingLines.length ? `${missingLines.join("\n")}\n` : ""}`
      : `${missingLines.join("\n")}\n`;
  } else if (missingLines.length === 0) {
    merged = userContent;
  } else {
    merged = [...lines.slice(0, headerAt), ...missingLines, ...lines.slice(headerAt)].join("\n");
    if (!merged.endsWith("\n")) merged += "\n";
  }
  const confDir = path.join(cacheDirectory(root), "clippy");
  const confFile = path.join(confDir, "clippy.toml");
  const existing = fs.existsSync(confFile) ? fs.readFileSync(confFile, "utf8") : undefined;
  if (existing !== merged) writeWhole(confFile, merged);
  return confDir;
}

export function workspaceHasDoctests(ownerDir: string): boolean {
  const genPrefix = `${path.resolve(ownerDir, "gen")}${path.sep}`;
  for (const file of collectRustFiles(ownerDir)) {
    if (!file.endsWith(".rs")) continue;
    const abs = path.resolve(file);
    if (abs.startsWith(genPrefix)) continue;
    const rel = path.relative(ownerDir, abs).replaceAll(path.sep, "/");
    if (isRustTestFile(rel)) continue;
    try {
      if (/^\s*\/\/[/!]\s*```/m.test(fs.readFileSync(abs, "utf8"))) return true;
    } catch {
      continue;
    }
  }
  return false;
}

function collectRustFiles(dir: string): string[] {
  return collectOwnerFiles(dir, SKIP_DIRS, isRustFile);
}

function rustFastStamps(root: string, ownerDir: string, clock?: { maxCtimeMs: number }): readonly [string, string][] {
  const genPrefix = `${path.resolve(ownerDir, "gen")}${path.sep}`;
  const allFiles = collectRustFiles(ownerDir);
  const nonGen: string[] = [];
  const genFiles: string[] = [];
  for (const file of allFiles) {
    if (path.resolve(file).startsWith(genPrefix)) genFiles.push(file);
    else nonGen.push(file);
  }
  return [
    ...computeOwnerFastStamps(root, nonGen, clock),
    ...computeOwnerFastStamps(root, genFiles, undefined),
  ];
}

function rustInputFingerprint(ownerDir: string, kind: "types" | "tests" | "driver", mode: TestProfile): string | undefined {
  let files = collectRustFiles(ownerDir);
  if (kind === "driver") {
    files = files.filter((file) => !isRustTestFile(path.relative(ownerDir, file).replaceAll(path.sep, "/")));
  }
  return computeOwnerFingerprint(ownerDir, files, "rust-v3", kind, mode);
}

function wireJsonLine(value: unknown): string {
  return JSON.stringify(value, (_k, v) => (typeof v === "bigint" ? v.toString() : v));
}

function toolVersion(cmd: string, args: string[], cwd: string): Promise<string | undefined> {
  return probeToolVersion(findRustBin(cmd), args, cwd);
}

async function fingerprintRust(ownerDir: string): Promise<TargetFingerprint> {
  const cwd = fs.existsSync(ownerDir) ? ownerDir : process.cwd();
  const auditBin = findRustBin("cargo-audit");
  const denyBin = findRustBin("cargo-deny");
  const [rustcVer, cargoVer, clippyVer, nextestVer, kaniVer, verusVer, auditVer, denyVer] = await Promise.all([
    toolVersion("rustc", ["--version"], cwd),
    toolVersion("cargo", ["--version"], cwd),
    toolVersion("cargo", ["clippy", "--version"], cwd),
    findRustBin("cargo-nextest") ? toolVersion("cargo", ["nextest", "--version"], cwd) : Promise.resolve(undefined),
    findRustBin("cargo-kani") ? toolVersion("cargo", ["kani", "--version"], cwd) : Promise.resolve(undefined),
    findRustBin("verus") ? toolVersion("verus", ["--version"], cwd) : Promise.resolve(undefined),
    auditBin ? probeToolVersion(auditBin, ["audit", "--version"], cwd) : Promise.resolve(undefined),
    denyBin ? probeToolVersion(denyBin, ["deny", "--version"], cwd) : Promise.resolve(undefined),
  ]);
  const extra: Record<string, string> = {};
  if (cargoVer) extra.cargo = cargoVer;
  if (clippyVer) extra.clippy = clippyVer;
  if (nextestVer) extra.nextest = nextestVer;
  if (kaniVer) extra.kani = kaniVer;
  if (verusVer) extra.verus = verusVer;
  if (auditVer) extra.audit = auditVer;
  if (denyVer) extra.deny = denyVer;
  return {
    id: "rust",
    version: rustcVer ?? "unknown",
    extra,
  };
}

interface RustReplayItem {
  readonly req: ReplayRequest;
  readonly traceContent: string;
  readonly kept: Awaited<ReturnType<typeof entry>> | undefined;
  readonly okSummary: string;
  readonly resolve: (outcome: StageOutcome) => void;
}

const rustReplayQueues = new Map<string, { items: RustReplayItem[]; scheduled: boolean }>();

function resolveRustReplayArgs(ownerDir: string): { args: string[]; manifest: string } | undefined {
  const { ownerManifest, genManifest, hasOwner, hasGen } = resolveRustManifests(ownerDir);
  if (!hasGen) return undefined;
  if (hasOwner && isWorkspaceManifest(ownerManifest) && isGenInWorkspace(ownerDir, ownerManifest)) {
    const genPkg = readRawCargoPackageName(genManifest);
    if (genPkg) {
      return {
        args: ["test", "-p", genPkg, "--test", "replay", "--", "--nocapture"],
        manifest: genManifest,
      };
    }
  }
  return {
    args: ["test", "--manifest-path", genManifest, "--test", "replay", "--", "--nocapture"],
    manifest: genManifest,
  };
}

async function runRustReplayItems(items: readonly RustReplayItem[]): Promise<void> {
  if (items.length === 0) return;
  const first = items[0]!.req;
  const resolved = resolveRustReplayArgs(first.ownerDir);
  if (!resolved) {
    const missing = path.join(first.ownerDir, "gen", "Cargo.toml");
    for (const item of items) {
      item.resolve({ ok: false, summary: `no generated Rust crate found at ${missing}` });
    }
    return;
  }

  const combinedContent = items.map((i) => i.traceContent).join("");
  const label = items.length === 1
    ? first.spec.name
    : `batch-${digest(items.map((i) => i.req.spec.name).join(",")).slice(0, 10)}`;
  const tracePath = path.join(cacheDirectory(first.root), `replay-rust-${label}.jsonl`);
  writeWhole(tracePath, combinedContent);

  const env: NodeJS.ProcessEnv = {
    VIBESTACK_REPLAY_TRACES: tracePath,
    ...(first.wireRoundtrip ? { VIBESTACK_WIRE_ROUNDTRIP: "1" } : {}),
  };
  const r = await runCargoCommand(resolved.args, first.ownerDir, env, first.memory.actionSignal);
  if (r.ok) {
    for (const item of items) {
      if (item.kept) store(item.req.memory, item.kept, true);
      item.resolve({ ok: true, summary: item.okSummary, cacheable: true });
    }
    return;
  }

  if (items.length === 1) {
    items[0]!.resolve({
      ok: false,
      summary: `generated Rust core disagreed with Quint on ${first.spec.name}`,
      detail: r.output,
      cacheable: false,
    });
    return;
  }

  for (const item of items) {
    const singlePath = path.join(cacheDirectory(item.req.root), `replay-rust-${item.req.spec.name}.jsonl`);
    writeWhole(singlePath, item.traceContent);
    const singleEnv: NodeJS.ProcessEnv = {
      VIBESTACK_REPLAY_TRACES: singlePath,
      ...(item.req.wireRoundtrip ? { VIBESTACK_WIRE_ROUNDTRIP: "1" } : {}),
    };
    const sr = await runCargoCommand(resolved.args, item.req.ownerDir, singleEnv, item.req.memory.actionSignal);
    if (sr.ok) {
      if (item.kept) store(item.req.memory, item.kept, true);
      item.resolve({ ok: true, summary: item.okSummary, cacheable: true });
    } else {
      item.resolve({
        ok: false,
        summary: `generated Rust core disagreed with Quint on ${item.req.spec.name}`,
        detail: sr.output,
        cacheable: false,
      });
    }
  }
}

async function prepareRustReplayItem(req: ReplayRequest): Promise<
  | { readonly immediate: StageOutcome }
  | { readonly traceContent: string; readonly kept: Awaited<ReturnType<typeof entry>> | undefined; readonly okSummary: string }
> {
  const manifest = path.join(req.ownerDir, "gen", "Cargo.toml");
  if (!fs.existsSync(manifest)) {
    return { immediate: { ok: false, summary: `no generated Rust crate found at ${manifest}` } };
  }
  const lines = req.traces.map((trace) => wireJsonLine({ module: req.spec.name, trace }));
  const traceContent = `${lines.join("\n")}\n`;
  const traceHash = digest(traceContent);
  const fp = await fingerprintRust(req.ownerDir);
  const genInputs = computeOwnerFingerprint(
    path.join(req.ownerDir, "gen"),
    collectOwnerFiles(path.join(req.ownerDir, "gen"), SKIP_DIRS, (name) => name.endsWith(".rs") || name === "Cargo.toml"),
    "rust-replay-v1",
    "tests",
    "normal",
  );
  const relOwner = path.relative(req.root, req.ownerDir).replaceAll(path.sep, "/");
  const kept = genInputs
    ? await entry(req.root, "action", `rust-replay:${relOwner}:${req.spec.name}`, {
      format: "rust-replay-v1",
      fp: JSON.stringify(fp),
      inputs: genInputs,
      traceHash,
      wireRoundtrip: String(Boolean(req.wireRoundtrip)),
    }, false)
    : undefined;
  const okSummary = `generated Rust agrees with Quint on ${req.traces.length} traces${req.wireRoundtrip ? " (with JSON wire roundtrip)" : ""}`;
  if (kept && recall<boolean>(req.memory, kept)) {
    return { immediate: { ok: true, summary: `${okSummary} (cached)`, cacheable: true } };
  }
  return { traceContent, kept, okSummary };
}

export async function replayRustBatch(reqs: readonly ReplayRequest[]): Promise<StageOutcome[]> {
  return runGroupedReplayBatch(reqs, prepareRustReplayItem, runRustReplayItems);
}

async function replayRustOwner(req: ReplayRequest): Promise<StageOutcome> {
  const prep = await prepareRustReplayItem(req);
  if ("immediate" in prep) return prep.immediate;
  const key = `${path.resolve(req.ownerDir)}\0${Boolean(req.wireRoundtrip)}`;
  return new Promise<StageOutcome>((resolve) => {
    let queue = rustReplayQueues.get(key);
    if (!queue) {
      queue = { items: [], scheduled: false };
      rustReplayQueues.set(key, queue);
    }
    queue.items.push({ req, ...prep, resolve });
    if (!queue.scheduled) {
      queue.scheduled = true;
      setTimeout(() => {
        const active = rustReplayQueues.get(key);
        rustReplayQueues.delete(key);
        if (active && active.items.length > 0) {
          void runRustReplayItems(active.items);
        }
      }, 0);
    }
  });
}

function resolveRustManifests(ownerDir: string) {
  const ownerManifest = path.join(ownerDir, "Cargo.toml");
  const genManifest = path.join(ownerDir, "gen", "Cargo.toml");
  return {
    ownerManifest,
    genManifest,
    hasOwner: fs.existsSync(ownerManifest),
    hasGen: fs.existsSync(genManifest),
  };
}

export async function runStrictCargoClippy(opts: {
  readonly targetFlags: readonly string[];
  readonly ownerDir: string;
  readonly clippyConfDir?: string;
  readonly subject: string;
  readonly testSubject: string;
  readonly signal?: AbortSignal;
}): Promise<StageOutcome | undefined> {
  if (opts.clippyConfDir) {
    const single = await runCargoCommand(
      ["clippy", ...opts.targetFlags, "--all-targets", "--", ...STRICT_CLIPPY_FLAGS],
      opts.ownerDir,
      { CLIPPY_CONF_DIR: opts.clippyConfDir },
      opts.signal,
    );
    if (!single.ok) {
      return {
        ok: false,
        summary: `${opts.subject} failed strict cargo clippy (--all-targets)`,
        detail: single.output,
        cacheable: false,
      };
    }
    return undefined;
  }
  const strictClippy = await runCargoCommand(
    ["clippy", ...opts.targetFlags, "--lib", "--bins", "--", ...STRICT_CLIPPY_FLAGS],
    opts.ownerDir,
    undefined,
    opts.signal,
  );
  if (!strictClippy.ok) {
    return {
      ok: false,
      summary: `${opts.subject} failed strict cargo clippy (--lib --bins)`,
      detail: strictClippy.output,
      cacheable: false,
    };
  }
  const testsClippy = await runCargoCommand(
    ["clippy", ...opts.targetFlags, "--tests", "--", "-D", "warnings"],
    opts.ownerDir,
    undefined,
    opts.signal,
  );
  if (!testsClippy.ok) {
    return {
      ok: false,
      summary: `${opts.testSubject} failed cargo clippy (--tests)`,
      detail: testsClippy.output,
      cacheable: false,
    };
  }
  return undefined;
}

export async function runKaniOrVerusVerify(opts: {
  readonly mode: "kani" | "verus";
  readonly req: VerifyRequest;
  readonly kept: Awaited<ReturnType<typeof entry>> | undefined;
  readonly allowMissingLocally: boolean;
  readonly kaniArgs: string[];
}): Promise<StageOutcome> {
  const { mode, req, kept, allowMissingLocally, kaniArgs } = opts;
  if (mode === "kani") {
    if (!findRustBin("cargo-kani")) {
      const strict = !allowMissingLocally || Boolean(process.env.CI);
      return {
        ok: !strict,
        summary: strict
          ? "cargo-kani is not installed"
          : "Kani skipped (not installed; install with `cargo install --locked kani-verifier && cargo kani setup`)",
        detail: "Install Kani with `cargo install --locked kani-verifier && cargo kani setup`, or set `stages.verify` to `\"none\"`.",
        cacheable: false,
      };
    }
    if (kept && recall<boolean>(req.memory, kept)) {
      return { ok: true, summary: "Kani proofs verified (cached)", detail: "", cacheable: true };
    }
    const r = await runCargoCommand(kaniArgs, req.ownerDir, undefined, req.memory.actionSignal);
    return finishVerifyOutcome(r.ok, r.output, "Kani proofs verified", "Kani verification failed", () => {
      if (kept) store(req.memory, kept, true);
    });
  }

  const verusExe = findRustBin("verus");
  if (!verusExe) {
    const strict = !allowMissingLocally || Boolean(process.env.CI);
    return {
      ok: !strict,
      summary: strict ? "verus is not installed" : "Verus skipped (not installed)",
      detail: "Install Verus and ensure `verus` is on PATH, or set `stages.verify` to `\"none\"`.",
      cacheable: false,
    };
  }
  const libRs = path.join(req.ownerDir, "src", "lib.rs");
  const targetFile = fs.existsSync(libRs) ? libRs : path.join(req.ownerDir, "src", "main.rs");
  if (!fs.existsSync(targetFile)) {
    return { ok: false, summary: "no src/lib.rs or src/main.rs found for Verus verification", cacheable: false };
  }
  if (kept && recall<boolean>(req.memory, kept)) {
    return { ok: true, summary: "Verus proofs verified (cached)", detail: "", cacheable: true };
  }
  return runVerifyTool(verusExe, [targetFile], req.ownerDir, "Verus proofs verified", "Verus verification failed", req.memory.actionSignal, () => {
    if (kept) store(req.memory, kept, true);
  });
}

const RUST_ADVISORY_RE = /RUSTSEC-\d+-\d+|vulnerabilit(?:y|ies)\s+found|advisories\s+FAILED|\bCrate:\s|\bTitle:\s|\bunsound\b|\byanked\b/i;
const RUST_AUDIT_OFFLINE_RE = /couldn't fetch|failed to fetch|could not resolve|unable to connect|network|advisory[- ]db|git error|no advisory|couldn't open|failed to load advisory|offline/i;

function isRustAuditOfflineSkip(output: string): boolean {
  return !RUST_ADVISORY_RE.test(output) && RUST_AUDIT_OFFLINE_RE.test(output);
}

async function runRustAdvisoryTool(
  bin: string,
  args: string[],
  ownerDir: string,
  summary: string,
  signal?: AbortSignal,
): Promise<StageOutcome | undefined> {
  const r = await exec(bin, args, ownerDir, process.env, undefined, signal);
  const out = `${r.stdout}\n${r.stderr}${r.stopped ? `\n${r.stopped}` : ""}`.trim();
  if ((r.status !== 0 || r.stopped) && !isRustAuditOfflineSkip(out)) {
    return { ok: false, summary, detail: out, cacheable: false };
  }
  return undefined;
}

async function runRustAuditCheck(ownerDir: string, signal?: AbortSignal): Promise<StageOutcome | undefined> {
  const auditBin = findRustBin("cargo-audit");
  if (auditBin) {
    const cargoHome = process.env.CARGO_HOME || path.join(os.homedir(), ".cargo");
    const hasLocalDb = fs.existsSync(path.join(cargoHome, "advisory-db"));
    const args = ["audit", ...(hasLocalDb || process.env.VIBESTACK_OFFLINE ? ["--no-fetch"] : [])];
    const failure = await runRustAdvisoryTool(auditBin, args, ownerDir, "Rust crate failed cargo audit", signal);
    if (failure) return failure;
  }

  const denyBin = findRustBin("cargo-deny");
  if (denyBin && (!auditBin || fs.existsSync(path.join(ownerDir, "deny.toml")))) {
    const args = ["deny", "check", "advisories", ...(process.env.VIBESTACK_OFFLINE ? ["--offline"] : [])];
    const failure = await runRustAdvisoryTool(denyBin, args, ownerDir, "Rust crate failed cargo deny check advisories", signal);
    if (failure) return failure;
  }

  return undefined;
}

async function typecheckRustOwner(req: TypecheckRequest): Promise<StageOutcome | undefined> {
  const { ownerManifest, genManifest, hasOwner, hasGen } = resolveRustManifests(req.ownerDir);
  if (!hasOwner && !hasGen) return undefined;

  const frozen = Boolean(req.frozen);
  const skipFormat = isFormatSkipped(req.owner.stages);
  const skipAudit = req.owner.stages.audit === "skip";
  const hasCargoLock = hasOwner && fs.existsSync(path.join(req.ownerDir, "Cargo.lock"));
  const useLocked = frozen && hasCargoLock;
  const fp = await fingerprintRust(req.ownerDir);
  const inputs = rustInputFingerprint(req.ownerDir, "types", "normal");
  const kept = inputs
    ? await entry(req.root, "types", req.dirPrefix, {
      format: "rust-types-v4",
      fp: JSON.stringify(fp),
      inputs,
      skipFormat: String(skipFormat),
      skipAudit: String(skipAudit),
      frozen: String(frozen),
    })
    : undefined;
  if (kept && recall<boolean>(req.memory, kept)) {
    return {
      ok: true,
      summary: "Rust crate passes policy lint and cargo clippy",
      detail: "",
      cacheable: true,
    };
  }

  const targetFlags = [
    ...(hasOwner
      ? (isWorkspaceManifest(ownerManifest) ? ["--workspace"] : ["--manifest-path", ownerManifest])
      : ["--manifest-path", genManifest]),
    ...(useLocked ? ["--locked"] : []),
  ];

  const fmtArgs = !skipFormat && hasOwner && findRustBin("rustfmt")
    ? resolveUserCargoFmtArgs(req.ownerDir, ownerManifest)
    : undefined;
  const clippyConfDir = ensureClippyConfDir(req.root, req.ownerDir);

  const [policyFailure, fmtRes, clippyFailure, auditFailure] = await Promise.all([
    policyLintStageFailure(req.ownerDir, "rust"),
    fmtArgs ? runCargoCommand(fmtArgs, req.ownerDir, undefined, req.memory.actionSignal) : Promise.resolve(undefined),
    runStrictCargoClippy({
      targetFlags,
      ownerDir: req.ownerDir,
      clippyConfDir,
      subject: "Rust crate",
      testSubject: "Rust tests",
      signal: req.memory.actionSignal,
    }),
    !skipAudit && hasCargoLock ? runRustAuditCheck(req.ownerDir, req.memory.actionSignal) : Promise.resolve(undefined),
  ]);

  if (policyFailure) return policyFailure;
  if (fmtRes && !fmtRes.ok) {
    return {
      ok: false,
      summary: "Rust crate failed cargo fmt --check",
      detail: fmtRes.output,
      cacheable: false,
    };
  }
  if (clippyFailure) return clippyFailure;
  if (auditFailure) return auditFailure;

  if (kept) store(req.memory, kept, true);
  return {
    ok: true,
    summary: "Rust crate passes policy lint and cargo clippy",
    detail: "",
    cacheable: true,
  };
}

function rustTestSubcommand(): string[] {
  return findRustBin("cargo-nextest") ? ["nextest", "run"] : ["test"];
}

async function testRustOwner(req: TestRequest): Promise<StageOutcome | undefined> {
  const { ownerManifest, genManifest, hasOwner, hasGen } = resolveRustManifests(req.ownerDir);
  const wantsProptest = req.owner.faces.proptest !== false;
  const hasGenProps = hasGen && wantsProptest && fs.existsSync(path.join(req.ownerDir, "gen", "tests", "properties.rs"));
  if (!hasOwner && !hasGenProps) return undefined;

  const frozen = Boolean(req.frozen);
  const hasCargoLock = hasOwner && fs.existsSync(path.join(req.ownerDir, "Cargo.lock"));
  const useLocked = frozen && hasCargoLock;

  const fp = await fingerprintRust(req.ownerDir);
  const inputs = rustInputFingerprint(req.ownerDir, "tests", req.mode);
  const kept = !req.fresh && inputs
    ? await entry(req.root, "tests", req.dirPrefix, {
      format: "rust-tests-v4",
      fp: JSON.stringify(fp),
      inputs,
      mode: req.mode,
      proptest: String(wantsProptest),
      frozen: String(frozen),
    })
    : undefined;
  if (kept && recall<boolean>(req.memory, kept)) {
    return { ok: true, summary: "Rust tests pass (cached)", detail: "", cacheable: true };
  }

  const subcmd = rustTestSubcommand();
  const isNextest = subcmd[0] === "nextest";
  const isWorkspace = hasOwner && isWorkspaceManifest(ownerManifest);
  const genIncludedInWorkspace = isWorkspace && isGenInWorkspace(req.ownerDir, ownerManifest);

  if (hasOwner) {
    const args = isWorkspace ? [...subcmd, "--workspace"] : [...subcmd, "--manifest-path", ownerManifest];
    if (useLocked) args.push("--locked");
    if (!isNextest && !workspaceHasDoctests(req.ownerDir)) {
      args.push("--all-targets");
    }
    const r = await runCargoCommand(args, req.ownerDir, undefined, req.memory.actionSignal);
    if (!r.ok) {
      return { ok: false, summary: "Rust tests failed", detail: r.output, cacheable: false };
    }
  }

  if (hasGenProps && !genIncludedInWorkspace) {
    const genLocked = frozen && fs.existsSync(path.join(req.ownerDir, "gen", "Cargo.lock"));
    const propRes = await runCargoCommand(
      [...subcmd, "--manifest-path", genManifest, ...(genLocked ? ["--locked"] : []), "--test", "properties"],
      req.ownerDir,
      undefined,
      req.memory.actionSignal,
    );
    if (!propRes.ok) {
      return { ok: false, summary: "Rust generated property tests failed", detail: propRes.output, cacheable: false };
    }
  }

  if (kept) store(req.memory, kept, true);
  return {
    ok: true,
    summary: `Rust tests pass${isNextest ? " (nextest)" : ""}`,
    detail: "",
    cacheable: true,
  };
}

async function verifyRustOwner(req: VerifyRequest): Promise<StageOutcome | undefined> {
  const mode = req.owner.stages.verify;
  if (mode !== "kani" && mode !== "verus") return undefined;

  const fp = await fingerprintRust(req.ownerDir);
  const inputs = rustInputFingerprint(req.ownerDir, "types", "normal");
  const kept = inputs
    ? await entry(req.root, "action", `rust-verify:${req.dirPrefix}`, {
      format: `rust-verify-${mode}-v1`,
      fp: JSON.stringify(fp),
      inputs,
    }, false)
    : undefined;
  const ownerManifest = path.join(req.ownerDir, "Cargo.toml");
  const kaniArgs = fs.existsSync(ownerManifest) && isWorkspaceManifest(ownerManifest) ? ["kani", "--workspace"] : ["kani"];
  return runKaniOrVerusVerify({ mode, req, kept, allowMissingLocally: false, kaniArgs });
}

export const rustTarget: TargetBackend = {
  id: "rust",
  label: "Rust",
  mode: "native-core",
  extensions: RUST_EXTENSIONS,
  manifestFiles: RUST_MANIFESTS,
  lockFiles: RUST_LOCKFILES,
  ignoreDirs: RUST_IGNORE_DIRS,
  emitOwner: emitRustOwner,
  replay: replayRustOwner,
  typecheck: typecheckRustOwner,
  runTests: testRustOwner,
  verify: verifyRustOwner,
  fingerprint: fingerprintRust,
  fastStamps: rustFastStamps,
  inputFingerprint: rustInputFingerprint,
  isTestFile: isRustTestFile,
};
